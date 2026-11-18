-- Product discounts, delivery coverage and minimum order quantities.
-- Adds immutable order snapshots so later product edits do not change existing orders.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS original_price numeric(14,2),
  ADD COLUMN IF NOT EXISTS delivery_fee numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delivery_scope text NOT NULL DEFAULT 'municipality',
  ADD COLUMN IF NOT EXISTS min_order_quantity integer NOT NULL DEFAULT 1;

ALTER TABLE public.product_reservations
  ADD COLUMN IF NOT EXISTS unit_price_snapshot numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delivery_fee_snapshot numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS delivery_included_snapshot boolean NOT NULL DEFAULT false;

ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS delivery_fee_amount numeric(14,2) NOT NULL DEFAULT 0;

UPDATE public.product_reservations pr
SET unit_price_snapshot = p.price
FROM public.products p
WHERE p.id = pr.product_id AND pr.unit_price_snapshot = 0 AND p.price > 0;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_original_price_gt_price') THEN
    ALTER TABLE public.products ADD CONSTRAINT products_original_price_gt_price CHECK (original_price IS NULL OR original_price > price);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_delivery_fee_nonnegative') THEN
    ALTER TABLE public.products ADD CONSTRAINT products_delivery_fee_nonnegative CHECK (delivery_fee >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_delivery_scope_valid') THEN
    ALTER TABLE public.products ADD CONSTRAINT products_delivery_scope_valid CHECK (delivery_scope IN ('municipality','province'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_min_order_quantity_positive') THEN
    ALTER TABLE public.products ADD CONSTRAINT products_min_order_quantity_positive CHECK (min_order_quantity >= 1);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_reservations_snapshot_nonnegative') THEN
    ALTER TABLE public.product_reservations ADD CONSTRAINT product_reservations_snapshot_nonnegative CHECK (unit_price_snapshot >= 0 AND delivery_fee_snapshot >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_delivery_fee_nonnegative') THEN
    ALTER TABLE public.sales ADD CONSTRAINT sales_delivery_fee_nonnegative CHECK (delivery_fee_amount >= 0);
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.reserve_product(
  _product_id uuid,
  _buyer_name text,
  _buyer_phone text,
  _buyer_address text,
  _public_landmarks text,
  _payment_method text,
  _quantity integer,
  _buyer_municipality text,
  _buyer_province text
)
RETURNS TABLE(reservation_id uuid, expires_at timestamptz, remaining_quantity integer, unit_price numeric, delivery_fee numeric, delivery_included boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_product public.products%ROWTYPE;
  v_reservation public.product_reservations%ROWTYPE;
  v_seller_municipality text;
  v_seller_province text;
  v_pending_quantity integer := 0;
  v_available integer := 0;
  v_delivery_included boolean := false;
  v_delivery_fee numeric(14,2) := 0;
BEGIN
  IF _quantity IS NULL OR _quantity < 1 THEN RAISE EXCEPTION 'Indica uma quantidade válida.'; END IF;
  IF length(trim(COALESCE(_buyer_name, ''))) < 2 THEN RAISE EXCEPTION 'Indica o nome do comprador.'; END IF;
  IF length(trim(COALESCE(_buyer_municipality, ''))) < 2 OR length(trim(COALESCE(_buyer_province, ''))) < 2 THEN
    RAISE EXCEPTION 'Indica a província e o município de entrega.';
  END IF;

  PERFORM public.expire_product_reservations();

  SELECT * INTO v_product FROM public.products WHERE id = _product_id FOR UPDATE;
  IF NOT FOUND OR v_product.status <> 'aprovado' OR COALESCE(v_product.quantity, 0) < 1
     OR length(trim(COALESCE(v_product.delivery_location, ''))) < 5 THEN
    RAISE EXCEPTION 'Este produto já não está disponível ou ainda não tem local público de entrega definido.';
  END IF;
  IF _quantity < GREATEST(COALESCE(v_product.min_order_quantity, 1), 1) THEN
    RAISE EXCEPTION 'A quantidade mínima para este produto é % unidade(s).', GREATEST(COALESCE(v_product.min_order_quantity, 1), 1);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.seller_payment_methods spm WHERE spm.seller_id = v_product.seller_id AND spm.method = _payment_method) THEN
    RAISE EXCEPTION 'O método de pagamento escolhido não é aceite por este vendedor.';
  END IF;

  SELECT municipality, province INTO v_seller_municipality, v_seller_province
  FROM public.sellers WHERE id = v_product.seller_id;

  v_delivery_included :=
    lower(trim(COALESCE(_buyer_province, ''))) = lower(trim(COALESCE(v_seller_province, '')))
    AND (
      v_product.delivery_scope = 'province'
      OR (v_product.delivery_scope = 'municipality'
          AND lower(trim(COALESCE(_buyer_municipality, ''))) = lower(trim(COALESCE(v_seller_municipality, ''))))
    );
  v_delivery_fee := CASE WHEN v_delivery_included THEN COALESCE(v_product.delivery_fee, 0) ELSE 0 END;

  SELECT COALESCE(sum(pr.requested_quantity), 0)::integer INTO v_pending_quantity
  FROM public.product_reservations pr
  WHERE pr.product_id = v_product.id AND pr.status = 'active' AND pr.expires_at > now();
  v_available := GREATEST(v_product.quantity - v_pending_quantity, 0);
  IF _quantity > v_available THEN
    RAISE EXCEPTION 'Stock disponível para novos pedidos: % unidade(s). Já existem pedidos à espera de confirmação.', v_available;
  END IF;

  INSERT INTO public.product_reservations (
    product_id, seller_id, buyer_name, buyer_phone, buyer_address, public_landmarks,
    payment_method, requested_quantity, status, expires_at,
    unit_price_snapshot, delivery_fee_snapshot, delivery_included_snapshot
  )
  VALUES (
    v_product.id, v_product.seller_id, trim(_buyer_name), trim(_buyer_phone), trim(_buyer_address),
    trim(_public_landmarks), trim(_payment_method), _quantity, 'active', now() + interval '24 hours',
    v_product.price, v_delivery_fee, v_delivery_included
  )
  RETURNING * INTO v_reservation;

  INSERT INTO public.notifications (type, message, metadata)
  VALUES (
    'pedido_compra_pendente',
    'Novo pedido de compra à espera da tua confirmação: ' || _quantity || ' unidade(s) de ' || v_product.name,
    jsonb_build_object('product_id', v_product.id, 'reservation_id', v_reservation.id, 'seller_id', v_product.seller_id,
      'buyer_name', v_reservation.buyer_name, 'quantity', _quantity, 'payment_method', v_reservation.payment_method,
      'available_quantity', v_available - _quantity, 'expires_at', v_reservation.expires_at,
      'unit_price', v_product.price, 'delivery_fee', v_delivery_fee, 'delivery_included', v_delivery_included)
  );

  RETURN QUERY SELECT v_reservation.id, v_reservation.expires_at, v_available - _quantity,
    v_product.price, v_delivery_fee, v_delivery_included;
END;
$function$;

CREATE OR REPLACE FUNCTION public.reserve_product_cart(
  _items jsonb, _buyer_name text, _buyer_phone text, _buyer_address text,
  _public_landmarks text, _buyer_municipality text, _buyer_province text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_item jsonb;
  v_product public.products%ROWTYPE;
  v_reservation public.product_reservations%ROWTYPE;
  v_quantity integer;
  v_payment_method text;
  v_seller_municipality text;
  v_seller_province text;
  v_pending_quantity integer;
  v_available integer;
  v_delivery_included boolean;
  v_delivery_fee numeric(14,2);
  v_results jsonb := '[]'::jsonb;
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) < 1 OR jsonb_array_length(_items) > 30 THEN
    RAISE EXCEPTION 'O carrinho deve conter entre 1 e 30 produtos.';
  END IF;
  IF length(trim(COALESCE(_buyer_name, ''))) < 2 OR length(trim(COALESCE(_buyer_phone, ''))) < 6
     OR length(trim(COALESCE(_buyer_address, ''))) < 3 OR length(trim(COALESCE(_public_landmarks, ''))) < 3
     OR length(trim(COALESCE(_buyer_municipality, ''))) < 2 OR length(trim(COALESCE(_buyer_province, ''))) < 2 THEN
    RAISE EXCEPTION 'Preenche os dados de contacto, província e município de entrega.';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_items) item GROUP BY item->>'productId' HAVING count(*) > 1) THEN
    RAISE EXCEPTION 'O carrinho contém produtos duplicados.';
  END IF;

  PERFORM public.expire_product_reservations();

  FOR v_item IN SELECT value FROM jsonb_array_elements(_items) ORDER BY value->>'productId' LOOP
    IF COALESCE(v_item->>'productId', '') !~* '^[0-9a-f-]{36}$' THEN RAISE EXCEPTION 'Um dos produtos do carrinho é inválido.'; END IF;
    v_quantity := (v_item->>'quantity')::integer;
    v_payment_method := trim(COALESCE(v_item->>'paymentMethod', ''));
    IF v_quantity < 1 OR v_quantity > 100000 THEN RAISE EXCEPTION 'Indica uma quantidade válida para cada produto.'; END IF;
    IF v_payment_method NOT IN ('keche', 'iban', 'express') THEN RAISE EXCEPTION 'Escolhe um método de pagamento aceite por cada vendedor.'; END IF;

    SELECT * INTO v_product FROM public.products WHERE id = (v_item->>'productId')::uuid FOR UPDATE;
    IF NOT FOUND OR v_product.status <> 'aprovado' OR length(trim(COALESCE(v_product.delivery_location, ''))) < 5 THEN
      RAISE EXCEPTION 'Um dos produtos já não está disponível para encomenda.';
    END IF;
    IF v_quantity < GREATEST(COALESCE(v_product.min_order_quantity, 1), 1) THEN
      RAISE EXCEPTION 'A quantidade mínima para "%" é % unidade(s).', v_product.name, GREATEST(COALESCE(v_product.min_order_quantity, 1), 1);
    END IF;

    SELECT municipality, province INTO v_seller_municipality, v_seller_province
    FROM public.sellers WHERE id = v_product.seller_id;
    v_delivery_included :=
      lower(trim(COALESCE(_buyer_province, ''))) = lower(trim(COALESCE(v_seller_province, '')))
      AND (v_product.delivery_scope = 'province'
        OR (v_product.delivery_scope = 'municipality'
          AND lower(trim(COALESCE(_buyer_municipality, ''))) = lower(trim(COALESCE(v_seller_municipality, '')))));
    v_delivery_fee := CASE WHEN v_delivery_included THEN COALESCE(v_product.delivery_fee, 0) ELSE 0 END;

    SELECT COALESCE(sum(pr.requested_quantity), 0)::integer INTO v_pending_quantity
    FROM public.product_reservations pr
    WHERE pr.product_id = v_product.id AND pr.status = 'active' AND pr.expires_at > now();
    v_available := GREATEST(COALESCE(v_product.quantity, 0) - v_pending_quantity, 0);
    IF v_quantity > v_available THEN
      RAISE EXCEPTION 'Stock insuficiente para "%". Disponível: % unidade(s).', v_product.name, v_available;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.seller_payment_methods spm WHERE spm.seller_id = v_product.seller_id AND spm.method = v_payment_method) THEN
      RAISE EXCEPTION 'O método de pagamento escolhido não é aceite pelo vendedor de "%".', v_product.name;
    END IF;

    INSERT INTO public.product_reservations (
      product_id, seller_id, buyer_name, buyer_phone, buyer_address, public_landmarks,
      payment_method, requested_quantity, status, expires_at,
      unit_price_snapshot, delivery_fee_snapshot, delivery_included_snapshot
    )
    VALUES (
      v_product.id, v_product.seller_id, trim(_buyer_name), trim(_buyer_phone), trim(_buyer_address),
      trim(_public_landmarks), v_payment_method, v_quantity, 'active', now() + interval '24 hours',
      v_product.price, v_delivery_fee, v_delivery_included
    )
    RETURNING * INTO v_reservation;

    INSERT INTO public.notifications (type, message, metadata)
    VALUES (
      'pedido_compra_pendente',
      'Novo pedido de compra à espera da tua confirmação: ' || v_quantity || ' unidade(s) de ' || v_product.name,
      jsonb_build_object('product_id', v_product.id, 'reservation_id', v_reservation.id, 'seller_id', v_product.seller_id,
        'buyer_name', v_reservation.buyer_name, 'quantity', v_quantity, 'payment_method', v_payment_method,
        'expires_at', v_reservation.expires_at, 'source', 'cart', 'unit_price', v_product.price,
        'delivery_fee', v_delivery_fee, 'delivery_included', v_delivery_included)
    );

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'reservation_id', v_reservation.id, 'expires_at', v_reservation.expires_at,
      'product_id', v_product.id, 'product_name', v_product.name, 'unit_price', v_product.price,
      'delivery_fee', v_delivery_fee, 'delivery_included', v_delivery_included, 'quantity', v_quantity,
      'seller_id', v_product.seller_id, 'contact_phone', v_product.contact_phone,
      'payment_method', v_payment_method, 'buyer_name', trim(_buyer_name), 'buyer_phone', trim(_buyer_phone),
      'buyer_address', trim(_buyer_address), 'public_landmarks', trim(_public_landmarks)
    ));
  END LOOP;
  RETURN v_results;
END;
$function$;

CREATE OR REPLACE FUNCTION public.confirm_product_reservation(_reservation_id uuid, _seller_id uuid)
RETURNS TABLE(sale_id uuid, commission_amount numeric, remaining_quantity integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_reservation public.product_reservations%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_sale_id uuid;
  v_commission numeric(14,2);
  v_amount numeric(14,2);
  v_goods_amount numeric(14,2);
  v_unit_price numeric(14,2);
  v_delivery_fee numeric(14,2);
BEGIN
  SELECT * INTO v_reservation FROM public.product_reservations WHERE id = _reservation_id AND seller_id = _seller_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido de compra não encontrado neste painel.'; END IF;
  SELECT * INTO v_product FROM public.products WHERE id = v_reservation.product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'O produto deste pedido já não existe.'; END IF;
  SELECT * INTO v_reservation FROM public.product_reservations WHERE id = _reservation_id AND seller_id = _seller_id FOR UPDATE;

  IF v_reservation.status <> 'active' THEN RAISE EXCEPTION 'Este pedido já foi confirmado, cancelado ou expirou.'; END IF;
  IF v_reservation.expires_at <= now() THEN RAISE EXCEPTION 'O prazo deste pedido expirou. O comprador deve fazer um novo pedido.'; END IF;
  IF v_product.status NOT IN ('aprovado', 'reservado') THEN RAISE EXCEPTION 'Este produto não está disponível para concluir o pedido.'; END IF;
  IF COALESCE(v_product.quantity, 0) < v_reservation.requested_quantity THEN
    RAISE EXCEPTION 'Stock insuficiente para confirmar este pedido. Existem % unidade(s).', COALESCE(v_product.quantity, 0);
  END IF;

  v_unit_price := COALESCE(NULLIF(v_reservation.unit_price_snapshot, 0), v_product.price);
  v_delivery_fee := COALESCE(v_reservation.delivery_fee_snapshot, 0);
  v_goods_amount := round(v_unit_price * v_reservation.requested_quantity, 2);
  v_amount := round((v_unit_price + v_delivery_fee) * v_reservation.requested_quantity, 2);
  v_commission := round(v_goods_amount * 0.05, 2);

  INSERT INTO public.sales (
    product_id, seller_id, buyer_name, buyer_phone, buyer_address, public_landmarks,
    payment_method, amount, delivery_fee_amount, quantity, sold_at, status
  )
  VALUES (
    v_product.id, _seller_id, v_reservation.buyer_name, v_reservation.buyer_phone,
    v_reservation.buyer_address, v_reservation.public_landmarks, v_reservation.payment_method,
    v_amount, round(v_delivery_fee * v_reservation.requested_quantity, 2),
    v_reservation.requested_quantity, now(), 'registada'
  ) RETURNING id INTO v_sale_id;

  INSERT INTO public.commissions (sale_id, seller_id, percent, amount, status)
  VALUES (v_sale_id, _seller_id, 5, v_commission, 'pendente');

  UPDATE public.products
  SET quantity = quantity - v_reservation.requested_quantity,
      sold_count = COALESCE(sold_count, 0) + v_reservation.requested_quantity,
      status = CASE WHEN quantity - v_reservation.requested_quantity <= 0 THEN 'vendido' ELSE 'aprovado' END,
      updated_at = now()
  WHERE id = v_product.id
  RETURNING quantity INTO remaining_quantity;

  UPDATE public.product_reservations SET status = 'confirmed', resolved_at = now()
  WHERE id = v_reservation.id AND status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Este pedido já foi processado por outra operação.'; END IF;

  INSERT INTO public.notifications (type, message, metadata)
  VALUES ('produto_vendido', 'Venda confirmada pelo vendedor: ' || v_reservation.requested_quantity || ' unidade(s) de ' || v_product.name,
    jsonb_build_object('product_id', v_product.id, 'reservation_id', v_reservation.id, 'sale_id', v_sale_id,
      'seller_id', _seller_id, 'buyer_name', v_reservation.buyer_name, 'quantity', v_reservation.requested_quantity,
      'amount', v_amount, 'delivery_fee_amount', round(v_delivery_fee * v_reservation.requested_quantity, 2),
      'remaining_quantity', remaining_quantity));
  INSERT INTO public.notifications (type, message, metadata)
  VALUES ('comissao_pendente', 'Comissão pendente de ' || v_commission || ' Kz',
    jsonb_build_object('sale_id', v_sale_id, 'seller_id', _seller_id, 'amount', v_commission, 'quantity', v_reservation.requested_quantity));

  sale_id := v_sale_id;
  commission_amount := v_commission;
  RETURN NEXT;
END;
$function$;

-- Remove obsolete overloads that could bypass the new quantity minimum and delivery calculation.
DROP FUNCTION IF EXISTS public.reserve_product(uuid, text, text, text, text, text);
DROP FUNCTION IF EXISTS public.reserve_product(uuid, text, text, text, text, text, integer);
DROP FUNCTION IF EXISTS public.reserve_product_cart(jsonb, text, text, text, text);

NOTIFY pgrst, 'reload schema';
