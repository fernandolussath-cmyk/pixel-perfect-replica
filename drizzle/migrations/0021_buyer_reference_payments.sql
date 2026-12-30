-- Buyer advance payments by fixed Multicaixa reference.
-- The proof is evidence submitted by the buyer, never a payment confirmation.
ALTER TABLE public.product_reservations
  ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'on_delivery'
    CHECK (payment_status IN ('on_delivery','awaiting_payment','proof_submitted','confirmed','rejected')),
  ADD COLUMN IF NOT EXISTS payment_confirmed_at timestamptz,
  ADD COLUMN IF NOT EXISTS payment_confirmed_by uuid,
  ADD COLUMN IF NOT EXISTS payment_rejection_reason text;

-- The fixed reference is a valid order payment method alongside the seller methods.
ALTER TABLE public.product_reservations
  DROP CONSTRAINT IF EXISTS product_reservations_payment_method_check;
ALTER TABLE public.product_reservations
  ADD CONSTRAINT product_reservations_payment_method_check
  CHECK (payment_method = ANY (ARRAY['keche'::text, 'iban'::text, 'express'::text, 'reference'::text]));

CREATE OR REPLACE FUNCTION public.set_product_reservation_payment_status()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.payment_method = 'reference' THEN
    IF TG_OP = 'INSERT' THEN
      NEW.payment_status := 'awaiting_payment';
    ELSIF OLD.payment_status = 'confirmed' AND NEW.payment_status <> 'confirmed' THEN
      RAISE EXCEPTION 'Um pagamento confirmado não pode ser revertido por esta operação.';
    END IF;
  ELSE
    NEW.payment_status := 'on_delivery';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reservation_payment_status ON public.product_reservations;
CREATE TRIGGER trg_reservation_payment_status
BEFORE INSERT OR UPDATE OF payment_method, payment_status
ON public.product_reservations
FOR EACH ROW EXECUTE FUNCTION public.set_product_reservation_payment_status();

CREATE TABLE IF NOT EXISTS public.buyer_payment_proofs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL REFERENCES public.product_reservations(id) ON DELETE CASCADE,
  proof_path text NOT NULL,
  buyer_phone text NOT NULL,
  status text NOT NULL DEFAULT 'em_analise'
    CHECK (status IN ('em_analise','confirmado','rejeitado')),
  admin_note text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid
);
CREATE INDEX IF NOT EXISTS buyer_payment_proofs_status_created_idx
  ON public.buyer_payment_proofs(status, submitted_at DESC);
CREATE INDEX IF NOT EXISTS buyer_payment_proofs_reservation_idx
  ON public.buyer_payment_proofs(reservation_id, submitted_at DESC);

ALTER TABLE public.buyer_payment_proofs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.buyer_payment_proofs FROM anon, authenticated;
GRANT SELECT ON public.buyer_payment_proofs TO authenticated;
GRANT ALL ON public.buyer_payment_proofs TO service_role;
DROP POLICY IF EXISTS "Admins read buyer payment proofs" ON public.buyer_payment_proofs;
CREATE POLICY "Admins read buyer payment proofs"
  ON public.buyer_payment_proofs FOR SELECT TO authenticated
  USING (public.has_role((select auth.uid()), 'admin'));

-- Keep pending advance-payment orders from advancing until funds are verified.
CREATE OR REPLACE FUNCTION public.guard_advance_payment_reservation_confirmation()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF OLD.payment_method = 'reference'
     AND NEW.status IN ('confirmed','preparing','shipped','delivered')
     AND OLD.payment_status <> 'confirmed'
     AND NEW.payment_status <> 'confirmed' THEN
    RAISE EXCEPTION 'A encomenda só pode avançar depois da confirmação administrativa do pagamento.';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_guard_advance_payment_reservation ON public.product_reservations;
CREATE TRIGGER trg_guard_advance_payment_reservation
BEFORE UPDATE OF status ON public.product_reservations
FOR EACH ROW EXECUTE FUNCTION public.guard_advance_payment_reservation_confirmation();

CREATE OR REPLACE FUNCTION public.review_buyer_payment_proof(
  _proof_id uuid,
  _admin_user_id uuid,
  _approve boolean,
  _note text DEFAULT ''
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_proof public.buyer_payment_proofs%ROWTYPE;
BEGIN
  IF NOT public.has_role(_admin_user_id, 'admin') THEN
    RAISE EXCEPTION 'Apenas o administrador pode rever pagamentos.';
  END IF;

  SELECT * INTO v_proof
  FROM public.buyer_payment_proofs
  WHERE id = _proof_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Comprovativo não encontrado.'; END IF;
  IF v_proof.status <> 'em_analise' THEN
    RAISE EXCEPTION 'Este comprovativo já foi revisto.';
  END IF;

  UPDATE public.buyer_payment_proofs
  SET status = CASE WHEN _approve THEN 'confirmado' ELSE 'rejeitado' END,
      admin_note = left(trim(COALESCE(_note, '')), 400),
      reviewed_at = now(),
      reviewed_by = _admin_user_id
  WHERE id = _proof_id;

  UPDATE public.product_reservations
  SET payment_status = CASE WHEN _approve THEN 'confirmed' ELSE 'rejected' END,
      payment_confirmed_at = CASE WHEN _approve THEN now() ELSE NULL END,
      payment_confirmed_by = CASE WHEN _approve THEN _admin_user_id ELSE NULL END,
      payment_rejection_reason = CASE WHEN _approve THEN NULL ELSE left(trim(COALESCE(_note, '')), 400) END
  WHERE id = v_proof.reservation_id
    AND payment_method = 'reference'
    AND payment_status IN ('awaiting_payment','proof_submitted','rejected');

  IF NOT FOUND THEN RAISE EXCEPTION 'A encomenda já foi paga, cancelada ou não aceita este método.'; END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.review_buyer_payment_proof(uuid,uuid,boolean,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_buyer_payment_proof(uuid,uuid,boolean,text) TO service_role;
REVOKE ALL ON FUNCTION public.set_product_reservation_payment_status() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_advance_payment_reservation_confirmation() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';