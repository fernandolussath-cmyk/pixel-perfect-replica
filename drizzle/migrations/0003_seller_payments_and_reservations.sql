-- Estrutura em falta no banco: métodos de pagamento do vendedor,
-- reservas de produtos e colunas de entrega.

ALTER TABLE public.sellers
  ADD COLUMN IF NOT EXISTS payment_methods text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS payment_details jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS delivery_location text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_email text NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS public.seller_payment_methods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES public.sellers(id) ON DELETE CASCADE,
  method text NOT NULL CHECK (method IN ('keche', 'iban', 'express')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (seller_id, method)
);

CREATE INDEX IF NOT EXISTS seller_payment_methods_seller_id_idx
  ON public.seller_payment_methods (seller_id);

ALTER TABLE public.seller_payment_methods ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON public.seller_payment_methods TO authenticated;
GRANT ALL ON public.seller_payment_methods TO service_role;

DROP POLICY IF EXISTS "Seller reads own payment methods" ON public.seller_payment_methods;
CREATE POLICY "Seller reads own payment methods"
  ON public.seller_payment_methods FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (SELECT 1 FROM public.sellers s WHERE s.id = seller_payment_methods.seller_id AND s.user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Seller inserts own payment methods" ON public.seller_payment_methods;
CREATE POLICY "Seller inserts own payment methods"
  ON public.seller_payment_methods FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (SELECT 1 FROM public.sellers s WHERE s.id = seller_payment_methods.seller_id AND s.user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Seller deletes own payment methods" ON public.seller_payment_methods;
CREATE POLICY "Seller deletes own payment methods"
  ON public.seller_payment_methods FOR DELETE TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (SELECT 1 FROM public.sellers s WHERE s.id = seller_payment_methods.seller_id AND s.user_id = auth.uid())
  );

CREATE TABLE IF NOT EXISTS public.product_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES public.sellers(id) ON DELETE CASCADE,
  buyer_name text NOT NULL,
  buyer_phone text NOT NULL,
  buyer_address text NOT NULL,
  public_landmarks text NOT NULL DEFAULT '',
  payment_method text NOT NULL CHECK (payment_method IN ('keche', 'iban', 'express')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'confirmed', 'cancelled', 'expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  resolved_at timestamptz
);

CREATE INDEX IF NOT EXISTS product_reservations_product_idx
  ON public.product_reservations (product_id, status);

ALTER TABLE public.product_reservations ENABLE ROW LEVEL SECURITY;

GRANT SELECT, UPDATE ON public.product_reservations TO authenticated;
GRANT ALL ON public.product_reservations TO service_role;

DROP POLICY IF EXISTS "Seller reads own reservations" ON public.product_reservations;
CREATE POLICY "Seller reads own reservations"
  ON public.product_reservations FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR seller_id IN (SELECT s.id FROM public.sellers s WHERE s.user_id = auth.uid())
  );

-- Guardar os métodos de pagamento do vendedor (escrita pelo servidor).
CREATE OR REPLACE FUNCTION public.save_seller_payment_methods(
  _seller_id uuid,
  _methods text[]
)
RETURNS text[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
  v_methods text[];
BEGIN
  SELECT user_id INTO v_owner FROM public.sellers WHERE id = _seller_id;

  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Conta de vendedor não encontrada.';
  END IF;

  IF coalesce(auth.role(), '') <> 'service_role'
     AND (auth.uid() IS NULL OR (auth.uid() IS DISTINCT FROM v_owner AND NOT public.has_role(auth.uid(), 'admin'))) THEN
    RAISE EXCEPTION 'Não tens permissão para alterar estes métodos de pagamento.';
  END IF;

  SELECT COALESCE(array_agg(method ORDER BY method), ARRAY[]::text[])
    INTO v_methods
  FROM (
    SELECT DISTINCT m AS method
    FROM unnest(COALESCE(_methods, ARRAY[]::text[])) AS x(m)
    WHERE m IN ('keche', 'iban', 'express')
  ) valid_methods;

  DELETE FROM public.seller_payment_methods WHERE seller_id = _seller_id;

  INSERT INTO public.seller_payment_methods (seller_id, method)
  SELECT _seller_id, m FROM unnest(v_methods) AS x(m);

  UPDATE public.sellers SET payment_methods = v_methods WHERE id = _seller_id;

  RETURN v_methods;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.save_seller_payment_methods(uuid, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_seller_payment_methods(uuid, text[]) TO service_role;

-- Reservar um produto aprovado por 24 horas (escrita pelo servidor).
CREATE OR REPLACE FUNCTION public.reserve_product(
  _product_id uuid,
  _buyer_name text,
  _buyer_phone text,
  _buyer_address text,
  _public_landmarks text,
  _payment_method text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product public.products%ROWTYPE;
  v_seller_name text;
  v_reservation_id uuid;
  v_expires_at timestamptz;
BEGIN
  IF _payment_method NOT IN ('keche', 'iban', 'express') THEN
    RAISE EXCEPTION 'Método de pagamento inválido.';
  END IF;

  SELECT * INTO v_product FROM public.products WHERE id = _product_id FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este produto já não está disponível.';
  END IF;

  IF v_product.status <> 'aprovado' THEN
    RAISE EXCEPTION 'Este produto já não está disponível. Atualiza a página para ver o estado atual.';
  END IF;

  SELECT store_name INTO v_seller_name FROM public.sellers WHERE id = v_product.seller_id;

  INSERT INTO public.product_reservations (
    product_id, seller_id, buyer_name, buyer_phone, buyer_address,
    public_landmarks, payment_method, status, expires_at
  ) VALUES (
    _product_id, v_product.seller_id, _buyer_name, _buyer_phone, _buyer_address,
    _public_landmarks, _payment_method, 'active', now() + interval '24 hours'
  )
  RETURNING id, expires_at INTO v_reservation_id, v_expires_at;

  UPDATE public.products
  SET status = 'reservado', updated_at = now()
  WHERE id = _product_id;

  INSERT INTO public.notifications (type, message, metadata)
  VALUES (
    'produto_reservado',
    'Compra confirmada: ' || v_product.name || ' — entrega em 24 horas',
    jsonb_build_object('product_id', _product_id, 'seller_id', v_product.seller_id, 'reservation_id', v_reservation_id)
  );

  RETURN jsonb_build_object('reservation_id', v_reservation_id, 'expires_at', v_expires_at);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reserve_product(uuid, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_product(uuid, text, text, text, text, text) TO service_role;

NOTIFY pgrst, 'reload schema';