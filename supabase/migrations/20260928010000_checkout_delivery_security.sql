-- Checkout, delivery, and row-level security functions/policies.
-- Derived from the project's existing Drizzle migrations so Supabase can build
-- the schema in the correct order after the initial baseline.

-- Product availability, public delivery details and 24-hour purchase reservations.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS delivery_location text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_email text NOT NULL DEFAULT '';

-- A reservation stores buyer contact details privately; never expose this table to public clients.
CREATE TABLE IF NOT EXISTS public.product_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES public.sellers(id) ON DELETE CASCADE,
  buyer_name text NOT NULL,
  buyer_phone text NOT NULL,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'confirmed', 'expired_sold', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  resolved_at timestamptz
);
CREATE INDEX IF NOT EXISTS product_reservations_expiry_idx
  ON public.product_reservations (status, expires_at);
CREATE INDEX IF NOT EXISTS product_reservations_product_idx
  ON public.product_reservations (product_id, status);
ALTER TABLE public.product_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_reservations FROM anon, authenticated;
GRANT ALL ON public.product_reservations TO service_role;

-- Public product pages can display a reservation status, but only approved products are listed for sale.
DROP POLICY IF EXISTS "Produtos aprovados publicos" ON public.products;
CREATE POLICY "Produtos publicos aprovados ou indisponiveis" ON public.products
  FOR SELECT TO anon USING (status IN ('aprovado', 'reservado', 'vendido'));
DROP POLICY IF EXISTS "Produtos visiveis autenticado" ON public.products;
CREATE POLICY "Produtos visiveis autenticado" ON public.products
  FOR SELECT TO authenticated
  USING (
    status IN ('aprovado', 'reservado', 'vendido')
    OR public.has_role(auth.uid(), 'admin')
    OR seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid())
  );


-- Reserved listings remain viewable to show that the product is temporarily unavailable.
DROP POLICY IF EXISTS "Imagens publicas" ON public.product_images;
CREATE POLICY "Imagens publicas" ON public.product_images FOR SELECT TO anon
  USING (EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = product_id AND p.status IN ('aprovado', 'reservado', 'vendido')
  ));
DROP POLICY IF EXISTS "Imagens visiveis autenticado" ON public.product_images;
CREATE POLICY "Imagens visiveis autenticado" ON public.product_images FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = product_id
      AND (p.status IN ('aprovado', 'reservado', 'vendido')
        OR public.has_role(auth.uid(), 'admin')
        OR p.seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid()))
  ));

-- Atomically reserve an available product for 24 hours.
CREATE OR REPLACE FUNCTION public.reserve_product(
  _product_id uuid,
  _buyer_name text,
  _buyer_phone text
)
RETURNS TABLE (reservation_id uuid, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product public.products%ROWTYPE;
  v_reservation public.product_reservations%ROWTYPE;
BEGIN
  PERFORM public.expire_product_reservations();

  SELECT * INTO v_product
  FROM public.products
  WHERE id = _product_id
  FOR UPDATE;

  IF NOT FOUND OR v_product.status <> 'aprovado' OR v_product.quantity < 1
     OR length(trim(COALESCE(v_product.delivery_location, ''))) < 5 THEN
    RAISE EXCEPTION 'Este produto já não está disponível para reserva ou ainda não tem local público de entrega definido.';
  END IF;

  INSERT INTO public.product_reservations (
    product_id, seller_id, buyer_name, buyer_phone, expires_at
  ) VALUES (
    v_product.id, v_product.seller_id, trim(_buyer_name), trim(_buyer_phone), now() + interval '24 hours'
  )
  RETURNING * INTO v_reservation;

  UPDATE public.products
  SET status = 'reservado', updated_at = now()
  WHERE id = v_product.id;

  INSERT INTO public.notifications (type, message, metadata)
  VALUES (
    'produto_reservado',
    'Produto reservado durante 24 horas: ' || v_product.name,
    jsonb_build_object(
      'product_id', v_product.id,
      'reservation_id', v_reservation.id,
      'seller_id', v_product.seller_id,
      'expires_at', v_reservation.expires_at
    )
  );

  RETURN QUERY SELECT v_reservation.id, v_reservation.expires_at;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_product(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_product(uuid, text, text) TO service_role;

-- After the deadline, record the reservation as an automatic sale, close the listing,
-- create the normal 5% commission, and notify the platform administrator.
CREATE OR REPLACE FUNCTION public.expire_product_reservations()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  v_sale_id uuid;
  v_commission numeric(14,2);
  v_count integer := 0;
BEGIN
  FOR r IN
    SELECT pr.id AS reservation_id, pr.product_id, pr.seller_id, pr.buyer_name,
           p.name AS product_name, p.price, s.full_name, s.store_name
    FROM public.product_reservations pr
    JOIN public.products p ON p.id = pr.product_id
    JOIN public.sellers s ON s.id = pr.seller_id
    WHERE pr.status = 'active'
      AND pr.expires_at <= now()
      AND p.status = 'reservado'
    FOR UPDATE OF pr SKIP LOCKED
  LOOP
    UPDATE public.product_reservations
    SET status = 'expired_sold', resolved_at = now()
    WHERE id = r.reservation_id AND status = 'active';

    IF NOT FOUND THEN CONTINUE; END IF;

    INSERT INTO public.sales (product_id, seller_id, buyer_name, amount, sold_at, status)
    VALUES (r.product_id, r.seller_id, r.buyer_name, r.price, now(), 'registada')
    RETURNING id INTO v_sale_id;

    v_commission := round(r.price * 0.05, 2);
    INSERT INTO public.commissions (sale_id, seller_id, percent, amount, status)
    VALUES (v_sale_id, r.seller_id, 5, v_commission, 'pendente');

    UPDATE public.products
    SET status = 'vendido', sold_count = sold_count + 1, updated_at = now()
    WHERE id = r.product_id AND status = 'reservado';

    INSERT INTO public.notifications (type, message, metadata)
    VALUES
      (
        'produto_vendido_automaticamente',
        'Reserva de 24 horas encerrada; produto registado como vendido: ' || r.product_name
          || ' (' || COALESCE(NULLIF(r.store_name, ''), r.full_name) || ')',
        jsonb_build_object('product_id', r.product_id, 'reservation_id', r.reservation_id, 'sale_id', v_sale_id)
      ),
      (
        'comissao_pendente',
        'Comissão pendente de ' || v_commission || ' Kz — '
          || COALESCE(NULLIF(r.store_name, ''), r.full_name),
        jsonb_build_object('sale_id', v_sale_id, 'amount', v_commission, 'automatic_expiry', true)
      );

    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.expire_product_reservations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_product_reservations() TO service_role;

-- Supabase projects support pg_cron; schedule expiry checks every minute.
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
DO $$
DECLARE v_job_id bigint;
BEGIN
  SELECT jobid INTO v_job_id FROM cron.job WHERE jobname = 'bazar-expire-product-reservations';
  IF v_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_job_id);
  END IF;
  PERFORM cron.schedule(
    'bazar-expire-product-reservations',
    '* * * * *',
    'SELECT public.expire_product_reservations();'
  );
END $$;

-- Protect privileged product and seller fields from client-side updates.
CREATE OR REPLACE FUNCTION public.protect_product_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') THEN
    NEW.status := OLD.status;
    NEW.sold_count := OLD.sold_count;
    NEW.seller_id := OLD.seller_id;
    NEW.is_demo := OLD.is_demo;
    NEW.rejection_reason := OLD.rejection_reason;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER protect_product_fields BEFORE UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.protect_product_fields();

CREATE OR REPLACE FUNCTION public.protect_seller_fields()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin') THEN
    NEW.can_publish := OLD.can_publish;
    NEW.account_status := OLD.account_status;
    NEW.block_reason := OLD.block_reason;
    NEW.user_id := OLD.user_id;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER protect_seller_fields BEFORE UPDATE ON public.sellers
FOR EACH ROW EXECUTE FUNCTION public.protect_seller_fields();

-- Add buyer checkout details and seller payment method support.
-- Buyer checkout details and seller-supported payment methods.
ALTER TABLE public.sellers
  ADD COLUMN IF NOT EXISTS payment_methods text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS payment_details jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.product_reservations
  ADD COLUMN IF NOT EXISTS buyer_address text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS public_landmarks text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT '';

-- Keep the reservation atomic while saving the buyer's delivery and payment preferences.
CREATE OR REPLACE FUNCTION public.reserve_product(
  _product_id uuid,
  _buyer_name text,
  _buyer_phone text,
  _buyer_address text,
  _public_landmarks text,
  _payment_method text
)
RETURNS TABLE (reservation_id uuid, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product public.products%ROWTYPE;
  v_reservation public.product_reservations%ROWTYPE;
BEGIN
  PERFORM public.expire_product_reservations();

  SELECT * INTO v_product
  FROM public.products
  WHERE id = _product_id
  FOR UPDATE;

  IF NOT FOUND OR v_product.status <> 'aprovado' OR v_product.quantity < 1
     OR length(trim(COALESCE(v_product.delivery_location, ''))) < 5 THEN
    RAISE EXCEPTION 'Este produto já não está disponível para reserva ou ainda não tem local público de entrega definido.';
  END IF;

  IF NOT (_payment_method = ANY(COALESCE(
      (SELECT s.payment_methods FROM public.sellers s WHERE s.id = v_product.seller_id),
      ARRAY[]::text[]
    ))) THEN
    RAISE EXCEPTION 'O método de pagamento escolhido não é aceite por este vendedor.';
  END IF;

  INSERT INTO public.product_reservations (
    product_id, seller_id, buyer_name, buyer_phone, buyer_address,
    public_landmarks, payment_method, expires_at
  ) VALUES (
    v_product.id, v_product.seller_id, trim(_buyer_name), trim(_buyer_phone),
    trim(_buyer_address), trim(_public_landmarks), trim(_payment_method),
    now() + interval '24 hours'
  )
  RETURNING * INTO v_reservation;

  UPDATE public.products
  SET status = 'reservado', updated_at = now()
  WHERE id = v_product.id;

  INSERT INTO public.notifications (type, message, metadata)
  VALUES (
    'produto_reservado',
    'Produto reservado durante 24 horas: ' || v_product.name,
    jsonb_build_object(
      'product_id', v_product.id,
      'reservation_id', v_reservation.id,
      'seller_id', v_product.seller_id,
      'expires_at', v_reservation.expires_at
    )
  );

  RETURN QUERY SELECT v_reservation.id, v_reservation.expires_at;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_product(uuid, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_product(uuid, text, text, text, text, text) TO service_role;

INSERT INTO public.municipalities (name, province, country, active) VALUES
  ('Kuito', 'Bié', 'Angola', true),
  ('Andulo', 'Bié', 'Angola', true),
  ('Camacupa', 'Bié', 'Angola', true),
  ('Catabola', 'Bié', 'Angola', true),
  ('Chinguar', 'Bié', 'Angola', true),
  ('Chitembo', 'Bié', 'Angola', true),
  ('Cuemba', 'Bié', 'Angola', true),
  ('Cunhinga', 'Bié', 'Angola', true),
  ('Nharea', 'Bié', 'Angola', true)
ON CONFLICT (name, province, country) DO UPDATE SET active = true;

-- Refresh PostgREST's schema cache after the migration is run.
NOTIFY pgrst, 'reload schema';
