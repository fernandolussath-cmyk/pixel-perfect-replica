-- Delivery is charged once per reservation/order, regardless of item quantity.
-- Existing listings predate explicit delivery setup; mark them for negotiation.
BEGIN;
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_delivery_scope_valid;
ALTER TABLE public.products
  ADD CONSTRAINT products_delivery_scope_valid
  CHECK (delivery_scope IN ('municipality', 'province', 'unconfigured'));
ALTER TABLE public.products ALTER COLUMN delivery_scope SET DEFAULT 'unconfigured';
UPDATE public.products
SET delivery_scope = 'unconfigured'
WHERE delivery_scope IN ('municipality', 'province');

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
  SELECT * INTO v_reservation FROM public.product_reservations
  WHERE id = _reservation_id AND seller_id = _seller_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido de compra não encontrado neste painel.'; END IF;

  SELECT * INTO v_product FROM public.products WHERE id = v_reservation.product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'O produto deste pedido já não existe.'; END IF;

  SELECT * INTO v_reservation FROM public.product_reservations
  WHERE id = _reservation_id AND seller_id = _seller_id FOR UPDATE;

  IF v_reservation.status <> 'active' THEN RAISE EXCEPTION 'Este pedido já foi confirmado, cancelado ou expirou.'; END IF;
  IF v_reservation.expires_at <= now() THEN RAISE EXCEPTION 'O prazo deste pedido expirou. O comprador deve fazer um novo pedido.'; END IF;
  IF v_product.status NOT IN ('aprovado', 'reservado') THEN RAISE EXCEPTION 'Este produto não está disponível para concluir o pedido.'; END IF;
  IF COALESCE(v_product.quantity, 0) < v_reservation.requested_quantity THEN
    RAISE EXCEPTION 'Stock insuficiente para confirmar este pedido. Existem % unidade(s).', COALESCE(v_product.quantity, 0);
  END IF;

  v_unit_price := COALESCE(NULLIF(v_reservation.unit_price_snapshot, 0), v_product.price);
  v_delivery_fee := COALESCE(v_reservation.delivery_fee_snapshot, 0);
  v_goods_amount := round(v_unit_price * v_reservation.requested_quantity, 2);
  v_amount := round(v_goods_amount + v_delivery_fee, 2);
  v_commission := round(v_goods_amount * 0.05, 2);

  INSERT INTO public.sales (
    product_id, seller_id, buyer_name, buyer_phone, buyer_address, public_landmarks,
    payment_method, amount, delivery_fee_amount, quantity, sold_at, status
  )
  VALUES (
    v_product.id, _seller_id, v_reservation.buyer_name, v_reservation.buyer_phone,
    v_reservation.buyer_address, v_reservation.public_landmarks, v_reservation.payment_method,
    v_amount, v_delivery_fee, v_reservation.requested_quantity, now(), 'registada'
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
      'amount', v_amount, 'delivery_fee_amount', v_delivery_fee, 'remaining_quantity', remaining_quantity));
  INSERT INTO public.notifications (type, message, metadata)
  VALUES ('comissao_pendente', 'Comissão pendente de ' || v_commission || ' Kz',
    jsonb_build_object('sale_id', v_sale_id, 'seller_id', _seller_id, 'amount', v_commission, 'quantity', v_reservation.requested_quantity));

  sale_id := v_sale_id;
  commission_amount := v_commission;
  RETURN NEXT;
END;
$function$;

COMMENT ON FUNCTION public.confirm_product_reservation(uuid, uuid)
IS 'bazar-delivery-fee-once-per-order-v1';

NOTIFY pgrst, 'reload schema';
COMMIT;
