-- Align reservation rules with the payment options selected on each product.
-- Reference payments are platform-managed and must not depend on seller payment methods.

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
RETURNS TABLE(
  reservation_id uuid,
  expires_at timestamptz,
  remaining_quantity integer,
  unit_price numeric,
  delivery_fee numeric,
  delivery_included boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
  v_payment_options text[];
BEGIN
  IF _quantity IS NULL OR _quantity < 1 THEN
    RAISE EXCEPTION 'Indica uma quantidade válida.';
  END IF;
  IF length(trim(COALESCE(_buyer_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Indica o nome do comprador.';
  END IF;
  IF length(trim(COALESCE(_buyer_municipality, ''))) < 2
     OR length(trim(COALESCE(_buyer_province, ''))) < 2 THEN
    RAISE EXCEPTION 'Indica a província e o município de entrega.';
  END IF;

  PERFORM public.expire_product_reservations();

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

  IF _quantity < GREATEST(COALESCE(v_product.min_order_quantity, 1), 1) THEN
    RAISE EXCEPTION 'A quantidade mínima para este produto é % unidade(s).', GREATEST(COALESCE(v_product.min_order_quantity, 1), 1);
  END IF;

  v_payment_options := COALESCE(v_product.payment_options, ARRAY['delivery','advance']::text[]);
  IF _payment_method = 'reference' THEN
    IF NOT ('advance' = ANY(v_payment_options)) THEN
      RAISE EXCEPTION 'Este produto não permite pagamento antecipado por referência.';
    END IF;
  ELSE
    IF NOT ('delivery' = ANY(v_payment_options)) THEN
      RAISE EXCEPTION 'Este produto só permite pagamento antecipado por referência.';
    END IF;
    IF _payment_method NOT IN ('keche', 'iban', 'express') OR NOT EXISTS (
      SELECT 1 FROM public.seller_payment_methods spm
      WHERE spm.seller_id = v_product.seller_id AND spm.method = _payment_method
    ) THEN
      RAISE EXCEPTION 'O método de pagamento escolhido não é aceite por este vendedor.';
    END IF;
  END IF;

  SELECT municipality, province INTO v_seller_municipality, v_seller_province
  FROM public.sellers WHERE id = v_product.seller_id;

  v_delivery_included :=
    lower(trim(COALESCE(_buyer_province, ''))) = lower(trim(COALESCE(v_seller_province, '')))
    AND (
      (v_product.delivery_scope = 'province')
      OR (
        v_product.delivery_scope = 'municipality'
        AND lower(trim(COALESCE(_buyer_municipality, ''))) = lower(trim(COALESCE(v_seller_municipality, '')))
      )
    );
  v_delivery_fee := CASE WHEN v_delivery_included THEN COALESCE(v_product.delivery_fee, 0) ELSE 0 END;

  SELECT COALESCE(sum(pr.requested_quantity), 0)::integer
  INTO v_pending_quantity
  FROM public.product_reservations pr
  WHERE pr.product_id = v_product.id AND pr.status = 'active' AND pr.expires_at > now();

  v_available := GREATEST(v_product.quantity - v_pending_quantity, 0);
  IF _quantity > v_available THEN
    RAISE EXCEPTION 'Stock disponível para novos pedidos: % unidade(s). Já existem pedidos à espera de confirmação.', v_available;
  END IF;

  INSERT INTO public.product_reservations (
    product_id, seller_id, buyer_name, buyer_phone, buyer_address,
    public_landmarks, payment_method, requested_quantity, status, expires_at,
    unit_price_snapshot, delivery_fee_snapshot, delivery_included_snapshot
  )
  VALUES (
    v_product.id, v_product.seller_id, trim(_buyer_name), trim(_buyer_phone),
    trim(_buyer_address), trim(_public_landmarks), trim(_payment_method),
    _quantity, 'active', now() + interval '24 hours',
    v_product.price, v_delivery_fee, v_delivery_included
  )
  RETURNING * INTO v_reservation;

  INSERT INTO public.notifications (type, message, metadata)
  VALUES (
    'pedido_compra_pendente',
    'Novo pedido de compra à espera da tua confirmação: ' || _quantity || ' unidade(s) de ' || v_product.name,
    jsonb_build_object(
      'product_id', v_product.id, 'reservation_id', v_reservation.id,
      'seller_id', v_product.seller_id, 'buyer_name', v_reservation.buyer_name,
      'quantity', _quantity, 'payment_method', v_reservation.payment_method,
      'available_quantity', v_available - _quantity, 'expires_at', v_reservation.expires_at,
      'unit_price', v_product.price, 'delivery_fee', v_delivery_fee,
      'delivery_included', v_delivery_included
    )
  );

  RETURN QUERY SELECT v_reservation.id, v_reservation.expires_at,
    v_available - _quantity, v_product.price, v_delivery_fee, v_delivery_included;
END;
$function$;

CREATE OR REPLACE FUNCTION public.reserve_product_variant_with_contacts(
  _product_id uuid,
  _variant_id uuid,
  _buyer_name text,
  _buyer_phone text,
  _buyer_alternate_phone text,
  _buyer_address text,
  _public_landmarks text,
  _payment_method text,
  _quantity integer,
  _buyer_municipality text,
  _buyer_province text,
  _affiliate_code text DEFAULT NULL::text
)
RETURNS TABLE(
  reservation_id uuid,
  expires_at timestamptz,
  remaining_quantity integer,
  unit_price numeric,
  delivery_fee numeric,
  delivery_included boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_product public.products%ROWTYPE;
  v_variant public.product_variants%ROWTYPE;
  v_reservation public.product_reservations%ROWTYPE;
  v_seller_municipality text;
  v_seller_province text;
  v_pending integer := 0;
  v_available integer := 0;
  v_delivery_included boolean := false;
  v_delivery_fee numeric(14,2) := 0;
  v_code text := upper(trim(COALESCE(_affiliate_code,'')));
  v_affiliate_id uuid;
  v_affiliate_percent numeric(5,2);
  v_payment_options text[];
BEGIN
  IF _quantity IS NULL OR _quantity < 1 THEN RAISE EXCEPTION 'Indica uma quantidade válida.'; END IF;
  IF length(trim(COALESCE(_buyer_name,''))) < 2 THEN RAISE EXCEPTION 'Indica o nome do comprador.'; END IF;
  IF length(trim(COALESCE(_buyer_municipality,''))) < 2 OR length(trim(COALESCE(_buyer_province,''))) < 2 THEN
    RAISE EXCEPTION 'Indica a província e o município de entrega.';
  END IF;

  PERFORM public.expire_product_reservations();
  SELECT * INTO v_product FROM public.products WHERE id = _product_id FOR UPDATE;
  IF NOT FOUND OR v_product.status <> 'aprovado' OR length(trim(COALESCE(v_product.delivery_location,''))) < 5 THEN
    RAISE EXCEPTION 'Este produto já não está disponível ou ainda não tem local público de entrega definido.';
  END IF;
  SELECT * INTO v_variant FROM public.product_variants
  WHERE id = _variant_id AND product_id = _product_id AND active = true
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'A opção seleccionada já não está disponível.'; END IF;
  IF _quantity < GREATEST(COALESCE(v_product.min_order_quantity,1),1) THEN
    RAISE EXCEPTION 'A quantidade mínima para este produto é % unidade(s).', GREATEST(COALESCE(v_product.min_order_quantity,1),1);
  END IF;

  v_payment_options := COALESCE(v_product.payment_options, ARRAY['delivery','advance']::text[]);
  IF _payment_method = 'reference' THEN
    IF NOT ('advance' = ANY(v_payment_options)) THEN
      RAISE EXCEPTION 'Este produto não permite pagamento antecipado por referência.';
    END IF;
  ELSE
    IF NOT ('delivery' = ANY(v_payment_options)) THEN
      RAISE EXCEPTION 'Este produto só permite pagamento antecipado por referência.';
    END IF;
    IF _payment_method NOT IN ('keche', 'iban', 'express') OR NOT EXISTS (
      SELECT 1 FROM public.seller_payment_methods spm
      WHERE spm.seller_id = v_product.seller_id AND spm.method = _payment_method
    ) THEN
      RAISE EXCEPTION 'O método de pagamento escolhido não é aceite por este vendedor.';
    END IF;
  END IF;

  SELECT municipality, province INTO v_seller_municipality, v_seller_province
  FROM public.sellers WHERE id = v_product.seller_id;
  v_delivery_included :=
    lower(trim(COALESCE(_buyer_province,''))) = lower(trim(COALESCE(v_seller_province,'')))
    AND (v_product.delivery_scope = 'province' OR
      (v_product.delivery_scope = 'municipality' AND lower(trim(COALESCE(_buyer_municipality,''))) = lower(trim(COALESCE(v_seller_municipality,'')))));
  v_delivery_fee := CASE WHEN v_delivery_included THEN COALESCE(v_product.delivery_fee,0) ELSE 0 END;

  SELECT COALESCE(sum(pr.requested_quantity),0)::integer INTO v_pending
  FROM public.product_reservations pr
  WHERE pr.variant_id = v_variant.id AND pr.status = 'active' AND pr.expires_at > now();
  v_available := GREATEST(v_variant.quantity - v_pending,0);
  IF _quantity > v_available THEN
    RAISE EXCEPTION 'Stock insuficiente para "%". Disponível: % unidade(s).', v_variant.label, v_available;
  END IF;

  INSERT INTO public.product_reservations (
    product_id, variant_id, variant_label_snapshot, seller_id, buyer_name, buyer_phone, buyer_alternate_phone,
    buyer_address, public_landmarks, payment_method, requested_quantity, status, expires_at,
    unit_price_snapshot, delivery_fee_snapshot, delivery_included_snapshot
  ) VALUES (
    v_product.id, v_variant.id, v_variant.label, v_product.seller_id, trim(_buyer_name), public.normalize_buyer_contact_phone(_buyer_phone, true),
    public.normalize_buyer_contact_phone(_buyer_alternate_phone), trim(_buyer_address), trim(_public_landmarks),
    trim(_payment_method), _quantity, 'active', now() + interval '24 hours',
    v_variant.price, v_delivery_fee, v_delivery_included
  ) RETURNING * INTO v_reservation;

  IF v_code <> '' THEN
    SELECT a.id, v_product.affiliate_commission_percent INTO v_affiliate_id, v_affiliate_percent
    FROM public.affiliates a
    WHERE upper(a.code) = v_code AND a.status = 'active'
      AND v_product.affiliate_enabled = true AND v_product.affiliate_commission_percent > 0
      AND (
        a.affiliate_type = 'platform'
        OR a.subscription_expires_at > now()
        OR EXISTS (
          SELECT 1 FROM public.notifications n
          WHERE n.type = 'affiliate_subscription_request'
            AND n.metadata @> jsonb_build_object('user_id', a.user_id, 'status', 'approved')
            AND COALESCE(NULLIF(n.metadata->>'subscription_expires_at','')::timestamptz, '-infinity'::timestamptz) > now()
        )
      )
    LIMIT 1;
    IF v_affiliate_id IS NOT NULL THEN
      UPDATE public.product_reservations SET affiliate_id = v_affiliate_id,
        affiliate_code_snapshot = v_code,
        affiliate_commission_percent_snapshot = v_affiliate_percent
      WHERE id = v_reservation.id;
    END IF;
  END IF;

  INSERT INTO public.notifications(type,message,metadata)
  VALUES ('pedido_compra_pendente',
    'Novo pedido de compra: ' || _quantity || ' unidade(s) de ' || v_product.name || ' — ' || v_variant.label,
    jsonb_build_object('product_id',v_product.id,'variant_id',v_variant.id,'variant_name',v_variant.label,
      'reservation_id',v_reservation.id,'seller_id',v_product.seller_id,'buyer_name',v_reservation.buyer_name,
      'quantity',_quantity,'payment_method',_payment_method,'available_quantity',v_available-_quantity,
      'expires_at',v_reservation.expires_at,'unit_price',v_variant.price,'delivery_fee',v_delivery_fee,
      'delivery_included',v_delivery_included));
  RETURN QUERY SELECT v_reservation.id,v_reservation.expires_at,v_available-_quantity,
    v_variant.price,v_delivery_fee,v_delivery_included;
END;
$function$;

NOTIFY pgrst, 'reload schema';
