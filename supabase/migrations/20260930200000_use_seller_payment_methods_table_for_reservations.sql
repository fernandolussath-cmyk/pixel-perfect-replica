-- Make product checkout validate payment methods from the dedicated seller table.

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

  IF NOT EXISTS (
    SELECT 1
    FROM public.seller_payment_methods spm
    WHERE spm.seller_id = v_product.seller_id
      AND spm.method = _payment_method
  ) THEN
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

NOTIFY pgrst, 'reload schema';
