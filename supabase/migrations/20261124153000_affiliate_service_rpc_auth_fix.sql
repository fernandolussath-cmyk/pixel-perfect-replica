-- Secure service-role RPC arguments for affiliate payouts and delivery notes.
BEGIN;

ALTER TABLE public.product_reservations
  ADD COLUMN IF NOT EXISTS express_delivery_note text NOT NULL DEFAULT '';

DROP FUNCTION IF EXISTS public.request_affiliate_payout();
CREATE OR REPLACE FUNCTION public.request_affiliate_payout(_user_id uuid)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_affiliate_id uuid;
  v_amount numeric(14,2);
  v_request_id uuid;
BEGIN
  SELECT id INTO v_affiliate_id
  FROM public.affiliates
  WHERE user_id = _user_id AND status = 'active'
  FOR UPDATE;
  IF v_affiliate_id IS NULL THEN RAISE EXCEPTION 'Activa uma conta de afiliado antes de solicitar um levantamento.'; END IF;

  SELECT COALESCE(sum(amount_kz), 0) INTO v_amount
  FROM public.affiliate_commissions
  WHERE affiliate_id = v_affiliate_id AND status = 'disponivel';
  IF v_amount <= 0 THEN RAISE EXCEPTION 'Não existe saldo disponível para levantamento.'; END IF;

  INSERT INTO public.affiliate_payout_requests (affiliate_id, amount_kz)
  VALUES (v_affiliate_id, v_amount)
  RETURNING id INTO v_request_id;

  UPDATE public.affiliate_commissions
  SET status = 'solicitada', payout_request_id = v_request_id
  WHERE affiliate_id = v_affiliate_id AND status = 'disponivel';

  RETURN v_request_id;
END;
$$;

DROP FUNCTION IF EXISTS public.review_affiliate_payout(uuid, text, text);
CREATE OR REPLACE FUNCTION public.review_affiliate_payout(
  _admin_id uuid,
  _request_id uuid,
  _decision text,
  _admin_note text DEFAULT ''
)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_request public.affiliate_payout_requests%ROWTYPE;
BEGIN
  IF NOT public.has_role(_admin_id, 'admin') THEN
    RAISE EXCEPTION 'Apenas a administração pode rever levantamentos de afiliados.';
  END IF;
  IF _decision NOT IN ('pago','rejeitado') THEN
    RAISE EXCEPTION 'Decisão de pagamento inválida.';
  END IF;

  SELECT * INTO v_request FROM public.affiliate_payout_requests
  WHERE id = _request_id FOR UPDATE;
  IF NOT FOUND OR v_request.status <> 'em_analise' THEN
    RAISE EXCEPTION 'Pedido de levantamento não encontrado ou já revisto.';
  END IF;

  UPDATE public.affiliate_payout_requests
  SET status = _decision,
      admin_note = trim(COALESCE(_admin_note,'')),
      reviewed_at = now(),
      reviewed_by = _admin_id
  WHERE id = _request_id;

  IF _decision = 'pago' THEN
    UPDATE public.affiliate_commissions
    SET status = 'paga', paid_at = now()
    WHERE payout_request_id = _request_id AND status = 'solicitada';
  ELSE
    UPDATE public.affiliate_commissions
    SET status = 'disponivel', payout_request_id = NULL
    WHERE payout_request_id = _request_id AND status = 'solicitada';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.request_affiliate_payout(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.review_affiliate_payout(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_affiliate_payout(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.review_affiliate_payout(uuid, uuid, text, text) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
