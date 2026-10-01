-- Buyer checkout creates a pending request only. Stock and commission change
-- exclusively when the seller confirms that request from the seller dashboard.
BEGIN;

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
  v_pending_quantity integer := 0;
  v_available integer := 0;
BEGIN
  IF _quantity IS NULL OR _quantity < 1 THEN
    RAISE EXCEPTION 'Indica uma quantidade válida.';
  END IF;
  IF length(trim(COALESCE(_buyer_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Indica o nome do comprador.';
  END IF;

  PERFORM public.expire_product_reservations();

  -- Serialize new requests for this product, without deducting physical stock.
  SELECT * INTO v_product
  FROM public.products
  WHERE id = _product_id
  FOR UPDATE;

  IF NOT FOUND
     OR v_product.status <> 'aprovado'
     OR COALESCE(v_product.quantity, 0) < 1
     OR length(trim(COALESCE(v_product.delivery_location, ''))) < 5 THEN
    RAISE EXCEPTION 'Este produto já não está disponível ou ainda não tem local público de entrega definido.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.seller_payment_methods spm
    WHERE spm.seller_id = v_product.seller_id
      AND spm.method = _payment_method
  ) THEN
    RAISE EXCEPTION 'O método de pagamento escolhido não é aceite por este vendedor.';
  END IF;

  SELECT COALESCE(sum(pr.requested_quantity), 0)::integer
  INTO v_pending_quantity
  FROM public.product_reservations pr
  WHERE pr.product_id = v_product.id
    AND pr.status = 'active'
    AND pr.expires_at > now();

  v_available := GREATEST(v_product.quantity - v_pending_quantity, 0);
  IF _quantity > v_available THEN
    RAISE EXCEPTION 'Stock disponível para novos pedidos: % unidade(s). Já existem pedidos à espera de confirmação.', v_available;
  END IF;

  INSERT INTO public.product_reservations (
    product_id, seller_id, buyer_name, buyer_phone, buyer_address,
    public_landmarks, payment_method, requested_quantity, status, expires_at
  )
  VALUES (
    v_product.id, v_product.seller_id, trim(_buyer_name), trim(_buyer_phone),
    trim(_buyer_address), trim(_public_landmarks), trim(_payment_method),
    _quantity, 'active', now() + interval '24 hours'
  )
  RETURNING * INTO v_reservation;

  -- Intentionally do NOT change products.quantity/status here.
  INSERT INTO public.notifications (type, message, metadata)
  VALUES (
    'pedido_compra_pendente',
    'Novo pedido de compra à espera da tua confirmação: ' || _quantity || ' unidade(s) de ' || v_product.name,
    jsonb_build_object(
      'product_id', v_product.id,
      'reservation_id', v_reservation.id,
      'seller_id', v_product.seller_id,
      'buyer_name', v_reservation.buyer_name,
      'quantity', _quantity,
      'payment_method', v_reservation.payment_method,
      'available_quantity', v_available - _quantity,
      'expires_at', v_reservation.expires_at
    )
  );

  RETURN QUERY SELECT v_reservation.id, v_reservation.expires_at, v_available - _quantity;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirm_product_reservation(
  _reservation_id uuid,
  _seller_id uuid
)
RETURNS TABLE (sale_id uuid, commission_amount numeric, remaining_quantity integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reservation public.product_reservations%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_sale_id uuid;
  v_commission numeric(14,2);
  v_amount numeric(14,2);
BEGIN
  -- Read enough to locate and lock the product first, serializing stock updates.
  SELECT * INTO v_reservation
  FROM public.product_reservations
  WHERE id = _reservation_id AND seller_id = _seller_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido de compra não encontrado neste painel.';
  END IF;

  SELECT * INTO v_product
  FROM public.products
  WHERE id = v_reservation.product_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'O produto deste pedido já não existe.';
  END IF;

  SELECT * INTO v_reservation
  FROM public.product_reservations
  WHERE id = _reservation_id AND seller_id = _seller_id
  FOR UPDATE;

  IF v_reservation.status <> 'active' THEN
    RAISE EXCEPTION 'Este pedido já foi confirmado, cancelado ou expirou.';
  END IF;
  IF v_reservation.expires_at <= now() THEN
    UPDATE public.product_reservations
    SET status = 'cancelled', resolved_at = now()
    WHERE id = v_reservation.id;
    RAISE EXCEPTION 'O prazo deste pedido expirou. O comprador deve fazer um novo pedido.';
  END IF;
  IF v_product.status NOT IN ('aprovado', 'reservado') THEN
    RAISE EXCEPTION 'Este produto não está disponível para concluir o pedido.';
  END IF;
  IF COALESCE(v_product.quantity, 0) < v_reservation.requested_quantity THEN
    RAISE EXCEPTION 'Stock insuficiente para confirmar este pedido. Existem % unidade(s).', COALESCE(v_product.quantity, 0);
  END IF;

  v_amount := round(v_product.price * v_reservation.requested_quantity, 2);
  v_commission := round(v_amount * 0.05, 2);

  INSERT INTO public.sales (
    product_id, seller_id, buyer_name, buyer_phone, buyer_address,
    public_landmarks, payment_method, amount, quantity, sold_at, status
  )
  VALUES (
    v_product.id, _seller_id, v_reservation.buyer_name, v_reservation.buyer_phone,
    v_reservation.buyer_address, v_reservation.public_landmarks,
    v_reservation.payment_method, v_amount, v_reservation.requested_quantity, now(), 'registada'
  )
  RETURNING id INTO v_sale_id;

  INSERT INTO public.commissions (sale_id, seller_id, percent, amount, status)
  VALUES (v_sale_id, _seller_id, 5, v_commission, 'pendente');

  UPDATE public.products
  SET
    quantity = quantity - v_reservation.requested_quantity,
    sold_count = COALESCE(sold_count, 0) + v_reservation.requested_quantity,
    status = CASE WHEN quantity - v_reservation.requested_quantity <= 0 THEN 'vendido' ELSE 'aprovado' END,
    updated_at = now()
  WHERE id = v_product.id
  RETURNING quantity INTO remaining_quantity;

  UPDATE public.product_reservations
  SET status = 'confirmed', resolved_at = now()
  WHERE id = v_reservation.id AND status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este pedido já foi processado por outra operação.';
  END IF;

  INSERT INTO public.notifications (type, message, metadata)
  VALUES (
    'produto_vendido',
    'Venda confirmada pelo vendedor: ' || v_reservation.requested_quantity || ' unidade(s) de ' || v_product.name,
    jsonb_build_object(
      'product_id', v_product.id,
      'reservation_id', v_reservation.id,
      'sale_id', v_sale_id,
      'seller_id', _seller_id,
      'buyer_name', v_reservation.buyer_name,
      'quantity', v_reservation.requested_quantity,
      'amount', v_amount,
      'remaining_quantity', remaining_quantity
    )
  );

  INSERT INTO public.notifications (type, message, metadata)
  VALUES (
    'comissao_pendente',
    'Comissão pendente de ' || v_commission || ' Kz',
    jsonb_build_object('sale_id', v_sale_id, 'seller_id', _seller_id, 'amount', v_commission, 'quantity', v_reservation.requested_quantity)
  );

  sale_id := v_sale_id;
  commission_amount := v_commission;
  RETURN NEXT;
END;
$$;

-- Expired requests are cancelled, never turned into sales or commissions.
CREATE OR REPLACE FUNCTION public.expire_product_reservations()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count integer := 0;
BEGIN
  WITH expired AS (
    SELECT id
    FROM public.product_reservations
    WHERE status = 'active' AND expires_at <= now()
    ORDER BY expires_at ASC
    LIMIT 100
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.product_reservations pr
  SET status = 'cancelled', resolved_at = now()
  FROM expired e
  WHERE pr.id = e.id
  RETURNING pr.id
  INTO v_count;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_product(uuid,text,text,text,text,text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_product(uuid,text,text,text,text,text,integer) TO service_role;
REVOKE ALL ON FUNCTION public.confirm_product_reservation(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_product_reservation(uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION public.expire_product_reservations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_product_reservations() TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
