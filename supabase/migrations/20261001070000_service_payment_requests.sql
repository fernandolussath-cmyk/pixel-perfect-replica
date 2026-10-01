-- Bazar do Bié: payment methods + buyer request form for approved services.
-- Stores only the selected payment method name; no banking credentials or account data.

BEGIN;

CREATE INDEX IF NOT EXISTS seller_payment_methods_seller_id_idx
  ON public.seller_payment_methods (seller_id);

ALTER TABLE public.seller_payment_methods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public reads payment methods for approved services" ON public.seller_payment_methods;
CREATE POLICY "Public reads payment methods for approved services"
  ON public.seller_payment_methods
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.services sv
      WHERE sv.seller_id = seller_payment_methods.seller_id
        AND sv.status = 'aprovado'
    )
  );

CREATE TABLE IF NOT EXISTS public.service_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES public.services(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES public.sellers(id) ON DELETE CASCADE,
  buyer_name text NOT NULL,
  buyer_phone text NOT NULL,
  buyer_address text NOT NULL,
  public_landmarks text NOT NULL DEFAULT '',
  payment_method text NOT NULL CHECK (payment_method IN ('keche','iban','express')),
  preferred_date date,
  preferred_time text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pendente'
    CHECK (status IN ('pendente','contactado','concluido','cancelado')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS service_requests_service_idx
  ON public.service_requests (service_id, created_at DESC);

CREATE INDEX IF NOT EXISTS service_requests_seller_idx
  ON public.service_requests (seller_id, created_at DESC);

ALTER TABLE public.service_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.service_requests FROM anon, authenticated;
GRANT ALL ON public.service_requests TO service_role;

CREATE OR REPLACE FUNCTION public.request_service(
  _service_id uuid,
  _buyer_name text,
  _buyer_phone text,
  _buyer_address text,
  _public_landmarks text,
  _payment_method text,
  _preferred_date date,
  _preferred_time text,
  _notes text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_service public.services%ROWTYPE;
  v_request_id uuid;
BEGIN
  SELECT *
  INTO v_service
  FROM public.services
  WHERE id = _service_id
    AND status = 'aprovado'
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este serviço não está disponível.';
  END IF;

  IF NOT v_service.is_available THEN
    RAISE EXCEPTION 'Este prestador não está a aceitar novos pedidos neste momento.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.seller_payment_methods spm
    WHERE spm.seller_id = v_service.seller_id
      AND spm.method = _payment_method
  ) THEN
    RAISE EXCEPTION 'A forma de pagamento escolhida não é aceite por este vendedor.';
  END IF;

  INSERT INTO public.service_requests (
    service_id,
    seller_id,
    buyer_name,
    buyer_phone,
    buyer_address,
    public_landmarks,
    payment_method,
    preferred_date,
    preferred_time,
    notes
  )
  VALUES (
    _service_id,
    v_service.seller_id,
    trim(_buyer_name),
    trim(_buyer_phone),
    trim(_buyer_address),
    trim(COALESCE(_public_landmarks, '')),
    trim(_payment_method),
    _preferred_date,
    trim(COALESCE(_preferred_time, '')),
    trim(COALESCE(_notes, ''))
  )
  RETURNING id INTO v_request_id;

  RETURN v_request_id;
END;
$$;

REVOKE ALL ON FUNCTION public.request_service(uuid,text,text,text,text,text,date,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_service(uuid,text,text,text,text,text,date,text,text)
  TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
