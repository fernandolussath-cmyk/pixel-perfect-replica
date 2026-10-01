-- Bazar do Bié: inventory-aware purchases and administrator purchase history.
-- A buyer selects a quantity; available stock is reduced atomically.
-- Seller manual sales also reduce only the quantity sold.

BEGIN;

ALTER TABLE public.product_reservations
  ADD COLUMN IF NOT EXISTS requested_quantity integer NOT NULL DEFAULT 1;

ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS quantity integer NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'product_reservations_requested_quantity_check'
      AND conrelid = 'public.product_reservations'::regclass
  ) THEN
    ALTER TABLE public.product_reservations
      ADD CONSTRAINT product_reservations_requested_quantity_check
      CHECK (requested_quantity > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'sales_quantity_check'
      AND conrelid = 'public.sales'::regclass
  ) THEN
    ALTER TABLE public.sales
      ADD CONSTRAINT sales_quantity_check
      CHECK (quantity > 0);
  END IF;
END
$$;

-- Historical reservations/sales were single-unit operations.
UPDATE public.product_reservations
SET requested_quantity = 1
WHERE requested_quantity IS NULL OR requested_quantity < 1;

UPDATE public.sales
SET quantity = 1
WHERE quantity IS NULL OR quantity < 1;

-- Only administrators can read buyer purchase information.
GRANT SELECT ON public.product_reservations TO authenticated;
DROP POLICY IF EXISTS "Admin reads product purchase records" ON public.product_reservations;
CREATE POLICY "Admin reads product purchase records"
  ON public.product_reservations
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Atomically reserve the requested number of units.
CREATE OR REPLACE FUNCTION public.reserve_product(
  _product_id uuid,
  _buyer_name text,
  _buyer_phone text,
  _buyer_address text,
  _public_landmarks text,
  _payment_method text,
  _quantity integer
)
RETURNS TABLE (reservation_id uuid, expires_at timestamptz, remaining_quantity integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product public.products%ROWTYPE;
  v_reservation public.product_reservations%ROWTYPE;
BEGIN
  IF _quantity IS NULL OR _quantity < 1 THEN
    RAISE EXCEPTION 'Indica uma quantidade válida.';
  END IF;

  PERFORM public.expire_product_reservations();

  SELECT *
  INTO v_product
  FROM public.products
  WHERE id = _product_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_product.status <> 'aprovado'
     OR v_product.quantity < _quantity
     OR length(trim(COALESCE(v_product.delivery_location, ''))) < 5 THEN
    RAISE EXCEPTION 'A quantidade solicitada já não está disponível ou o produto ainda não tem local público de entrega definido.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.seller_payment_methods spm
    WHERE spm.seller_id = v_product.seller_id
      AND spm.method = _payment_method
  ) THEN
    RAISE EXCEPTION 'O método de pagamento escolhido não é aceite por este vendedor.';
  END IF;

  INSERT INTO public.product_reservations (
    product_id,
    seller_id,
    buyer_name,
    buyer_phone,
    buyer_address,
    public_landmarks,
    payment_method,
    requested_quantity,
    expires_at
  )
  VALUES (
    v_product.id,
    v_product.seller_id,
    trim(_buyer_name),
    trim(_buyer_phone),
    trim(_buyer_address),
    trim(_public_landmarks),
    trim(_payment_method),
    _quantity,
    now() + interval '24 hours'
  )
  RETURNING * INTO v_reservation;

  UPDATE public.products
  SET
    quantity = quantity - _quantity,
    status = CASE
      WHEN quantity - _quantity <= 0 THEN 'reservado'
      ELSE 'aprovado'
    END,
    updated_at = now()
  WHERE id = v_product.id
  RETURNING * INTO v_product;

  INSERT INTO public.notifications (type, message, metadata)
  VALUES (
    'produto_reservado',
    'Compra solicitada: ' || _quantity || ' unidade(s) de ' || v_product.name,
    jsonb_build_object(
      'product_id', v_product.id,
      'reservation_id', v_reservation.id,
      'seller_id', v_product.seller_id,
      'buyer_name', v_reservation.buyer_name,
      'quantity', _quantity,
      'payment_method', v_reservation.payment_method,
      'remaining_quantity', v_product.quantity,
      'expires_at', v_reservation.expires_at
    )
  );

  RETURN QUERY
  SELECT v_reservation.id, v_reservation.expires_at, v_product.quantity;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_product(uuid,text,text,text,text,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_product(uuid,text,text,text,text,text,integer) TO service_role;

-- Finalize expired reservations as sales. Inventory was already deducted at reservation time.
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
    SELECT
      pr.id AS reservation_id,
      pr.product_id,
      pr.seller_id,
      pr.buyer_name,
      pr.requested_quantity,
      p.name AS product_name,
      p.price,
      p.quantity AS remaining_quantity,
      s.full_name,
      s.store_name
    FROM public.product_reservations pr
    JOIN public.products p ON p.id = pr.product_id
    JOIN public.sellers s ON s.id = pr.seller_id
    WHERE pr.status = 'active'
      AND pr.expires_at <= now()
      AND p.status IN ('aprovado', 'reservado')
    FOR UPDATE OF pr SKIP LOCKED
  LOOP
    UPDATE public.product_reservations
    SET status = 'expired_sold', resolved_at = now()
    WHERE id = r.reservation_id AND status = 'active';

    IF NOT FOUND THEN CONTINUE; END IF;

    INSERT INTO public.sales (
      product_id,
      seller_id,
      buyer_name,
      amount,
      quantity,
      sold_at,
      status
    )
    VALUES (
      r.product_id,
      r.seller_id,
      r.buyer_name,
      r.price * r.requested_quantity,
      r.requested_quantity,
      now(),
      'registada'
    )
    RETURNING id INTO v_sale_id;

    v_commission := round((r.price * r.requested_quantity) * 0.05, 2);

    INSERT INTO public.commissions (
      sale_id,
      seller_id,
      percent,
      amount,
      status
    )
    VALUES (
      v_sale_id,
      r.seller_id,
      5,
      v_commission,
      'pendente'
    );

    UPDATE public.products
    SET
      sold_count = sold_count + r.requested_quantity,
      status = CASE
        WHEN quantity <= 0 THEN 'vendido'
        ELSE 'aprovado'
      END,
      updated_at = now()
    WHERE id = r.product_id;

    INSERT INTO public.notifications (type, message, metadata)
    VALUES (
      'produto_vendido_automaticamente',
      'Compra confirmada após 24 horas: ' || r.requested_quantity || ' unidade(s) de ' || r.product_name,
      jsonb_build_object(
        'product_id', r.product_id,
        'reservation_id', r.reservation_id,
        'sale_id', v_sale_id,
        'quantity', r.requested_quantity
      )
    );

    INSERT INTO public.notifications (type, message, metadata)
    VALUES (
      'comissao_pendente',
      'Comissão pendente de ' || v_commission || ' Kz — '
        || COALESCE(NULLIF(r.store_name, ''), r.full_name),
      jsonb_build_object(
        'sale_id', v_sale_id,
        'amount', v_commission,
        'quantity', r.requested_quantity,
        'automatic_expiry', true
      )
    );

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.expire_product_reservations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_product_reservations() TO service_role;

-- Refresh PostgREST schema cache after the DDL.
NOTIFY pgrst, 'reload schema';

COMMIT;
