-- Run against the project database as a privileged test session; everything rolls back.
BEGIN;
DO $$
DECLARE v_product public.products%ROWTYPE; v_method text; v_id uuid; v_sale uuid; v_cart jsonb; v_rejected boolean;
BEGIN
  SELECT p.* INTO STRICT v_product FROM public.products p
  WHERE p.status = 'aprovado' AND p.quantity >= 10 AND p.min_order_quantity = 1
    AND length(trim(p.delivery_location)) >= 5
    AND EXISTS (SELECT 1 FROM public.seller_payment_methods m WHERE m.seller_id = p.seller_id)
    AND NOT EXISTS (SELECT 1 FROM public.product_reservations r WHERE r.product_id = p.id AND r.status = 'active' AND r.expires_at > now())
  LIMIT 1;
  SELECT method INTO STRICT v_method FROM public.seller_payment_methods WHERE seller_id = v_product.seller_id LIMIT 1;

  v_rejected := false;
  BEGIN
    PERFORM public.reserve_product_with_contacts(v_product.id,'Contact regression','','Rua teste','Mercado',v_method,1,'Kuito','Bié',NULL,'924456789');
  EXCEPTION WHEN raise_exception THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'Primary required regression'; END IF;

  v_rejected := false;
  BEGIN
    PERFORM public.reserve_product_with_contacts(v_product.id,'Contact regression','923456789','Rua teste','Mercado',v_method,1,'Kuito','Bié',NULL,'invalid');
  EXCEPTION WHEN raise_exception THEN v_rejected := true; END;
  IF NOT v_rejected THEN RAISE EXCEPTION 'Alternate validation regression'; END IF;

  SELECT reservation_id INTO STRICT v_id FROM public.reserve_product_with_contacts(v_product.id,'Contact regression','923456789','Rua teste','Mercado',v_method,1,'Kuito','Bié',NULL,'00244 924 456 789');
  IF NOT EXISTS (SELECT 1 FROM public.product_reservations WHERE id=v_id AND buyer_phone='244923456789' AND buyer_alternate_phone='244924456789') THEN RAISE EXCEPTION 'Reservation persistence regression'; END IF;
  SELECT sale_id INTO STRICT v_sale FROM public.confirm_product_reservation(v_id,v_product.seller_id);
  IF NOT EXISTS (SELECT 1 FROM public.sales WHERE id=v_sale AND buyer_phone='244923456789' AND buyer_alternate_phone='244924456789') THEN RAISE EXCEPTION 'Confirmed sale persistence regression'; END IF;

  SELECT reservation_id INTO STRICT v_id FROM public.reserve_product_with_contacts(v_product.id,'Contact regression','923456789','Rua teste','Mercado',v_method,1,'Kuito','Bié',NULL,'+244 923 456 789');
  IF NOT EXISTS (SELECT 1 FROM public.product_reservations WHERE id=v_id AND buyer_phone=buyer_alternate_phone) THEN RAISE EXCEPTION 'Duplicate allowed regression'; END IF;

  SELECT reservation_id INTO STRICT v_id FROM public.reserve_product_with_contacts(v_product.id,'Contact regression','923456789','Rua teste','Mercado',v_method,1,'Kuito','Bié');
  IF NOT EXISTS (SELECT 1 FROM public.product_reservations WHERE id=v_id AND buyer_alternate_phone IS NULL) THEN RAISE EXCEPTION 'Optional alternate regression'; END IF;

  v_cart := public.reserve_product_cart_with_contacts(jsonb_build_array(jsonb_build_object('productId',v_product.id,'quantity',1,'paymentMethod',v_method)),'Contact regression','923456789','Rua teste','Mercado','Kuito','Bié','924456789');
  v_id := (v_cart->0->>'reservation_id')::uuid;
  IF NOT EXISTS (SELECT 1 FROM public.product_reservations WHERE id=v_id AND buyer_alternate_phone='244924456789') THEN RAISE EXCEPTION 'Cart persistence regression'; END IF;
END $$;
ROLLBACK;