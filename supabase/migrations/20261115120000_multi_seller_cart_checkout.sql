-- Atomic multi-seller cart checkout. A cart is converted into one pending
-- reservation per product, with all reservations committed or rolled back together.
BEGIN;

CREATE OR REPLACE FUNCTION public.reserve_product_cart(
  _items jsonb,
  _buyer_name text,
  _buyer_phone text,
  _buyer_address text,
  _public_landmarks text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_item jsonb;
  v_product public.products%ROWTYPE;
  v_reservation public.product_reservations%ROWTYPE;
  v_quantity integer;
  v_payment_method text;
  v_pending_quantity integer;
  v_available integer;
  v_results jsonb := '[]'::jsonb;
BEGIN
  IF jsonb_typeof(_items) <> 'array'
     OR jsonb_array_length(_items) < 1
     OR jsonb_array_length(_items) > 30 THEN
    RAISE EXCEPTION 'O carrinho deve conter entre 1 e 30 produtos.';
  END IF;
  IF length(trim(COALESCE(_buyer_name, ''))) < 2
     OR length(trim(COALESCE(_buyer_phone, ''))) < 6
     OR length(trim(COALESCE(_buyer_address, ''))) < 3
     OR length(trim(COALESCE(_public_landmarks, ''))) < 3 THEN
    RAISE EXCEPTION 'Preenche todos os dados de contacto e entrega.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(_items) item
    GROUP BY item->>'productId'
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'O carrinho contém produtos duplicados.';
  END IF;

  PERFORM public.expire_product_reservations();

  -- Stable lock order prevents deadlocks when different carts overlap.
  FOR v_item IN
    SELECT value
    FROM jsonb_array_elements(_items)
    ORDER BY value->>'productId'
  LOOP
    IF COALESCE(v_item->>'productId', '') !~* '^[0-9a-f-]{36}$' THEN
      RAISE EXCEPTION 'Um dos produtos do carrinho é inválido.';
    END IF;
    v_quantity := (v_item->>'quantity')::integer;
    v_payment_method := trim(COALESCE(v_item->>'paymentMethod', ''));

    IF v_quantity < 1 OR v_quantity > 100000 THEN
      RAISE EXCEPTION 'Indica uma quantidade válida para cada produto.';
    END IF;
    IF v_payment_method NOT IN ('keche', 'iban', 'express') THEN
      RAISE EXCEPTION 'Escolhe um método de pagamento aceite por cada vendedor.';
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item->>'productId')::uuid
    FOR UPDATE;

    IF NOT FOUND
       OR v_product.status <> 'aprovado'
       OR length(trim(COALESCE(v_product.delivery_location, ''))) < 5 THEN
      RAISE EXCEPTION 'Um dos produtos já não está disponível para encomenda.';
    END IF;

    SELECT COALESCE(sum(pr.requested_quantity), 0)::integer
    INTO v_pending_quantity
    FROM public.product_reservations pr
    WHERE pr.product_id = v_product.id
      AND pr.status = 'active'
      AND pr.expires_at > now();

    v_available := GREATEST(COALESCE(v_product.quantity, 0) - v_pending_quantity, 0);
    IF v_quantity > v_available THEN
      RAISE EXCEPTION 'Stock insuficiente para "%". Disponível: % unidade(s).', v_product.name, v_available;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM public.seller_payment_methods spm
      WHERE spm.seller_id = v_product.seller_id
        AND spm.method = v_payment_method
    ) THEN
      RAISE EXCEPTION 'O método de pagamento escolhido não é aceite pelo vendedor de "%".', v_product.name;
    END IF;

    INSERT INTO public.product_reservations (
      product_id, seller_id, buyer_name, buyer_phone, buyer_address,
      public_landmarks, payment_method, requested_quantity, status, expires_at
    )
    VALUES (
      v_product.id, v_product.seller_id, trim(_buyer_name), trim(_buyer_phone),
      trim(_buyer_address), trim(_public_landmarks), v_payment_method,
      v_quantity, 'active', now() + interval '24 hours'
    )
    RETURNING * INTO v_reservation;

    INSERT INTO public.notifications (type, message, metadata)
    VALUES (
      'pedido_compra_pendente',
      'Novo pedido de compra à espera da tua confirmação: ' || v_quantity || ' unidade(s) de ' || v_product.name,
      jsonb_build_object(
        'product_id', v_product.id,
        'reservation_id', v_reservation.id,
        'seller_id', v_product.seller_id,
        'buyer_name', v_reservation.buyer_name,
        'quantity', v_quantity,
        'payment_method', v_payment_method,
        'expires_at', v_reservation.expires_at,
        'source', 'cart'
      )
    );

    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'reservation_id', v_reservation.id,
      'expires_at', v_reservation.expires_at,
      'product_id', v_product.id,
      'product_name', v_product.name,
      'unit_price', v_product.price,
      'quantity', v_quantity,
      'seller_id', v_product.seller_id,
      'contact_phone', v_product.contact_phone,
      'payment_method', v_payment_method,
      'buyer_name', trim(_buyer_name),
      'buyer_phone', trim(_buyer_phone),
      'buyer_address', trim(_buyer_address),
      'public_landmarks', trim(_public_landmarks)
    ));
  END LOOP;

  RETURN v_results;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_product_cart(jsonb,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_product_cart(jsonb,text,text,text,text) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
