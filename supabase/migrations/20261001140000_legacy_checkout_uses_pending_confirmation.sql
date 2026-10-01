-- Make older six-argument checkout clients follow the same seller-confirmation flow.
BEGIN;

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
  v_result record;
BEGIN
  SELECT * INTO v_result
  FROM public.reserve_product(
    _product_id,
    _buyer_name,
    _buyer_phone,
    _buyer_address,
    _public_landmarks,
    _payment_method,
    1
  );

  RETURN jsonb_build_object(
    'reservation_id', v_result.reservation_id,
    'expires_at', v_result.expires_at,
    'remaining_quantity', v_result.remaining_quantity
  );
END;
$$;

-- Some older checkouts marked a listing as reserved without deducting stock.
-- Restore visibility only when positive physical stock remains.
UPDATE public.products
SET status = 'aprovado', updated_at = now()
WHERE status = 'reservado' AND quantity > 0;

-- Expired orders are handled by expire_product_reservations(); do not try to
-- update then raise inside confirm_product_reservation because exceptions roll
-- back the update as well.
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
  SELECT * INTO v_reservation
  FROM public.product_reservations
  WHERE id = _reservation_id AND seller_id = _seller_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido de compra não encontrado neste painel.'; END IF;

  SELECT * INTO v_product FROM public.products WHERE id = v_reservation.product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'O produto deste pedido já não existe.'; END IF;

  SELECT * INTO v_reservation
  FROM public.product_reservations
  WHERE id = _reservation_id AND seller_id = _seller_id
  FOR UPDATE;

  IF v_reservation.status <> 'active' THEN
    RAISE EXCEPTION 'Este pedido já foi confirmado, cancelado ou expirou.';
  END IF;
  IF v_reservation.expires_at <= now() THEN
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
  IF NOT FOUND THEN RAISE EXCEPTION 'Este pedido já foi processado por outra operação.'; END IF;

  INSERT INTO public.notifications (type, message, metadata)
  VALUES (
    'produto_vendido',
    'Venda confirmada pelo vendedor: ' || v_reservation.requested_quantity || ' unidade(s) de ' || v_product.name,
    jsonb_build_object(
      'product_id', v_product.id, 'reservation_id', v_reservation.id, 'sale_id', v_sale_id,
      'seller_id', _seller_id, 'buyer_name', v_reservation.buyer_name,
      'quantity', v_reservation.requested_quantity, 'amount', v_amount,
      'remaining_quantity', remaining_quantity
    )
  );
  INSERT INTO public.notifications (type, message, metadata)
  VALUES (
    'comissao_pendente', 'Comissão pendente de ' || v_commission || ' Kz',
    jsonb_build_object('sale_id', v_sale_id, 'seller_id', _seller_id, 'amount', v_commission, 'quantity', v_reservation.requested_quantity)
  );

  sale_id := v_sale_id;
  commission_amount := v_commission;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_product(uuid,text,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_product(uuid,text,text,text,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.confirm_product_reservation(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_product_reservation(uuid,uuid) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
