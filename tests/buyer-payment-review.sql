-- Run through the privileged Cloud data tool. Always rolls back all fixtures.
BEGIN;
DO $$
DECLARE
  admin_id uuid;
  product_row public.products%ROWTYPE;
  order_id uuid;
  proof_id uuid;
  original_expiry timestamptz;
  actual_expiry timestamptz;
  actual_status text;
  case_number integer;
BEGIN
  SELECT user_id INTO STRICT admin_id FROM public.user_roles WHERE role = 'admin' LIMIT 1;
  SELECT p.* INTO STRICT product_row FROM public.products p
  WHERE COALESCE(jsonb_array_length(p.variants), 0) = 0
    AND NOT EXISTS (SELECT 1 FROM public.product_variants v WHERE v.product_id = p.id AND v.active)
  LIMIT 1;
  FOR case_number IN 1..4 LOOP
    original_expiry := CASE WHEN case_number = 2 THEN now() + interval '48 hours' ELSE now() - interval '1 hour' END;
    INSERT INTO public.product_reservations
      (product_id, seller_id, buyer_name, buyer_phone, buyer_address, payment_method, expires_at, status)
    VALUES (product_row.id, product_row.seller_id, 'Regression fixture', '923456789', 'Test only', 'reference', original_expiry,
      CASE WHEN case_number >= 3 THEN 'cancelled' ELSE 'active' END)
    RETURNING id INTO order_id;
    INSERT INTO public.buyer_payment_proofs (reservation_id, proof_path, buyer_phone)
    VALUES (order_id, 'regression-only/no-file', '923456789') RETURNING id INTO proof_id;

    IF case_number = 3 THEN
      BEGIN
        PERFORM public.review_buyer_payment_proof(proof_id, admin_id, true, '');
        RAISE EXCEPTION 'TEST FAILED: cancelled order approval succeeded';
      EXCEPTION WHEN raise_exception THEN
        IF SQLERRM NOT LIKE 'Não é possível aprovar o pagamento:%' THEN RAISE; END IF;
      END;
      SELECT status INTO actual_status FROM public.buyer_payment_proofs WHERE id = proof_id;
      IF actual_status <> 'em_analise' THEN RAISE EXCEPTION 'TEST FAILED: rejected approval modified proof'; END IF;
    ELSE
      PERFORM public.review_buyer_payment_proof(proof_id, admin_id, case_number <> 4, 'Test rejection');
      SELECT expires_at, payment_status INTO actual_expiry, actual_status
      FROM public.product_reservations WHERE id = order_id;
      IF case_number = 1 AND (actual_expiry < now() + interval '24 hours' OR actual_status <> 'confirmed') THEN
        RAISE EXCEPTION 'TEST FAILED: expired active order did not get 24 hours';
      ELSIF case_number = 2 AND actual_expiry <> original_expiry THEN
        RAISE EXCEPTION 'TEST FAILED: longer deadline was shortened';
      ELSIF case_number = 4 AND (actual_expiry <> original_expiry OR actual_status <> 'rejected') THEN
        RAISE EXCEPTION 'TEST FAILED: rejection of cancelled order failed';
      END IF;
    END IF;
  END LOOP;
END;
$$;
ROLLBACK;