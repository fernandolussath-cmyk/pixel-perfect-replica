-- Remove qualquer sobrecarga antiga dos RPCs do Express.
-- O erro "ambiguous function" acontece quando o PostgREST encontra
-- mais de uma assinatura possível com o mesmo nome.
-- Depois fica exatamente uma função para marketplace e uma para externo.

BEGIN;

DO $$
DECLARE
  v_function record;
BEGIN
  FOR v_function IN
    SELECT
      p.oid::regprocedure AS signature
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'create_marketplace_express_delivery',
        'create_external_express_delivery'
      )
  LOOP
    EXECUTE 'DROP FUNCTION IF EXISTS ' || v_function.signature::text;
  END LOOP;
END
$$;

-- Assinatura única: marketplace.
CREATE FUNCTION public.create_marketplace_express_delivery(
  _sale_id uuid,
  _pickup_address text,
  _pickup_reference text,
  _notes text,
  _destination_zone_id uuid,
  _origin_zone_id uuid,
  _payment_method text
)
RETURNS TABLE (
  delivery_id uuid,
  tracking_code text,
  total_price numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_auth_user uuid := auth.uid();
  v_seller_id uuid;
  v_sale public.sales%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_seller public.sellers%ROWTYPE;
  v_settings public.express_settings%ROWTYPE;
  v_zone public.express_zones%ROWTYPE;
  v_delivery_id uuid;
  v_tracking text;
  v_base numeric(14,2);
  v_discount_percent numeric(5,2);
  v_discount_amount numeric(14,2);
  v_total numeric(14,2);
BEGIN
  IF v_auth_user IS NULL AND coalesce(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Inicia sessão na conta de vendedor para solicitar uma entrega.';
  END IF;

  IF coalesce(auth.role(), '') <> 'service_role' THEN
    SELECT s.id INTO v_seller_id
    FROM public.sellers s
    WHERE s.user_id = v_auth_user
    LIMIT 1;

    IF v_seller_id IS NULL THEN
      RAISE EXCEPTION 'A conta autenticada não corresponde a um vendedor.';
    END IF;
  END IF;

  SELECT * INTO v_sale
  FROM public.sales s
  WHERE s.id = _sale_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A venda/pedido indicado não foi encontrado.';
  END IF;

  IF coalesce(auth.role(), '') <> 'service_role'
     AND v_sale.seller_id IS DISTINCT FROM v_seller_id THEN
    RAISE EXCEPTION 'Não tens permissão para solicitar a entrega desta venda.';
  END IF;

  SELECT * INTO v_product
  FROM public.products p
  WHERE p.id = v_sale.product_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'O produto desta venda já não existe.';
  END IF;

  SELECT * INTO v_seller
  FROM public.sellers s
  WHERE s.id = v_sale.seller_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'O vendedor desta venda não foi encontrado.';
  END IF;

  IF length(trim(coalesce(_pickup_address, ''))) < 3 THEN
    RAISE EXCEPTION 'Indica o local onde a encomenda será recolhida.';
  END IF;

  SELECT * INTO v_settings
  FROM public.express_settings es
  WHERE es.id = true;

  IF NOT FOUND OR v_settings.base_price IS NULL THEN
    RAISE EXCEPTION 'O preço do Bazar do Bié Express ainda não foi configurado pelo administrador.';
  END IF;

  SELECT * INTO v_zone
  FROM public.express_zones ez
  WHERE ez.id = _destination_zone_id
    AND ez.active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Seleciona uma zona de destino válida.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.express_deliveries ed
    WHERE ed.sale_id = _sale_id
      AND ed.delivery_status NOT IN ('cancelada', 'falha_entrega')
  ) THEN
    RAISE EXCEPTION 'Esta venda já possui uma solicitação de entrega Express ativa.';
  END IF;

  v_base := round(
    v_settings.base_price
      + coalesce(v_zone.delivery_fee, 0)
      + coalesce(v_settings.additional_fee, 0),
    2
  );
  v_discount_percent := greatest(
    least(coalesce(v_settings.marketplace_discount_percent, 0), 100),
    0
  );
  v_discount_amount := round(v_base * v_discount_percent / 100, 2);
  v_total := greatest(round(v_base - v_discount_amount, 2), 0);

  INSERT INTO public.express_deliveries (
    tracking_code, delivery_type, requester_user_id, seller_id, sale_id,
    sender_name, sender_phone, pickup_address, pickup_reference,
    recipient_name, recipient_phone, delivery_address, delivery_reference,
    package_type, package_description, package_quantity, package_weight,
    package_size, notes, origin_zone_id, destination_zone_id,
    base_price, zone_fee, discount_percent, discount_amount, additional_fee,
    total_price, payment_method, payment_status, delivery_status
  )
  VALUES (
    'BBE-' || to_char(now(), 'YYYYMMDD') || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
    'marketplace',
    CASE WHEN coalesce(auth.role(), '') = 'service_role' THEN NULL ELSE v_auth_user END,
    v_sale.seller_id,
    v_sale.id,
    coalesce(nullif(trim(v_seller.store_name), ''), v_seller.full_name),
    coalesce(v_seller.phone, ''),
    trim(_pickup_address),
    trim(coalesce(_pickup_reference, '')),
    trim(v_sale.buyer_name),
    trim(coalesce(v_sale.buyer_phone, '')),
    trim(coalesce(v_sale.buyer_address, '')),
    trim(coalesce(v_sale.public_landmarks, '')),
    'Produto',
    trim(coalesce(v_product.name, 'Encomenda')),
    greatest(coalesce(v_sale.quantity, 1), 1),
    '',
    '',
    trim(coalesce(_notes, '')),
    _origin_zone_id,
    _destination_zone_id,
    v_settings.base_price,
    coalesce(v_zone.delivery_fee, 0),
    v_discount_percent,
    v_discount_amount,
    coalesce(v_settings.additional_fee, 0),
    v_total,
    trim(coalesce(_payment_method, 'Pagamento no ato da entrega')),
    'pendente',
    'solicitacao_recebida'
  )
  RETURNING id, tracking_code, total_price
  INTO v_delivery_id, v_tracking, v_total;

  INSERT INTO public.notifications (type, recipient, message, metadata)
  VALUES (
    'express_nova_entrega_marketplace',
    'admin',
    'Nova solicitação do Bazar do Bié Express para a venda ' ||
      _sale_id::text || ': ' || v_tracking,
    jsonb_build_object(
      'delivery_id', v_delivery_id,
      'tracking_code', v_tracking,
      'sale_id', _sale_id,
      'seller_id', v_sale.seller_id,
      'buyer_name', v_sale.buyer_name
    )
  );

  RETURN QUERY SELECT v_delivery_id, v_tracking, v_total;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_marketplace_express_delivery(
  uuid, text, text, text, uuid, uuid, text
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_marketplace_express_delivery(
  uuid, text, text, text, uuid, uuid, text
) TO authenticated, service_role;


-- Assinatura única: envio externo.
CREATE FUNCTION public.create_external_express_delivery(
  _sender_name text,
  _sender_phone text,
  _pickup_address text,
  _pickup_reference text,
  _recipient_name text,
  _recipient_phone text,
  _delivery_address text,
  _delivery_reference text,
  _package_type text,
  _package_description text,
  _package_quantity integer,
  _package_weight text,
  _package_size text,
  _notes text,
  _destination_zone_id uuid,
  _origin_zone_id uuid,
  _payment_method text
)
RETURNS TABLE (
  delivery_id uuid,
  tracking_code text,
  total_price numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_settings public.express_settings%ROWTYPE;
  v_zone public.express_zones%ROWTYPE;
  v_delivery_id uuid;
  v_tracking text;
  v_total numeric(14,2);
BEGIN
  IF length(trim(coalesce(_sender_name, ''))) < 2
     OR length(trim(coalesce(_recipient_name, ''))) < 2 THEN
    RAISE EXCEPTION 'Indica os nomes do remetente e do destinatário.';
  END IF;

  IF length(trim(coalesce(_sender_phone, ''))) < 6
     OR length(trim(coalesce(_recipient_phone, ''))) < 6 THEN
    RAISE EXCEPTION 'Indica os telefones do remetente e do destinatário.';
  END IF;

  IF length(trim(coalesce(_pickup_address, ''))) < 3
     OR length(trim(coalesce(_delivery_address, ''))) < 3 THEN
    RAISE EXCEPTION 'Indica os locais de recolha e entrega.';
  END IF;

  IF coalesce(_package_quantity, 0) < 1 THEN
    RAISE EXCEPTION 'A quantidade da encomenda deve ser pelo menos 1.';
  END IF;

  SELECT * INTO v_settings
  FROM public.express_settings es
  WHERE es.id = true;

  IF NOT FOUND OR v_settings.base_price IS NULL THEN
    RAISE EXCEPTION 'O preço do Bazar do Bié Express ainda não foi configurado pelo administrador.';
  END IF;

  SELECT * INTO v_zone
  FROM public.express_zones ez
  WHERE ez.id = _destination_zone_id
    AND ez.active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Seleciona uma zona de entrega válida.';
  END IF;

  v_total := round(
    v_settings.base_price
      + coalesce(v_zone.delivery_fee, 0)
      + coalesce(v_settings.additional_fee, 0),
    2
  );

  INSERT INTO public.express_deliveries (
    tracking_code, delivery_type, requester_user_id,
    sender_name, sender_phone, pickup_address, pickup_reference,
    recipient_name, recipient_phone, delivery_address, delivery_reference,
    package_type, package_description, package_quantity, package_weight,
    package_size, notes, origin_zone_id, destination_zone_id,
    base_price, zone_fee, discount_percent, discount_amount, additional_fee,
    total_price, payment_method, payment_status, delivery_status
  )
  VALUES (
    'BBE-' || to_char(now(), 'YYYYMMDD') || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
    'external',
    auth.uid(),
    trim(_sender_name),
    trim(_sender_phone),
    trim(_pickup_address),
    trim(coalesce(_pickup_reference, '')),
    trim(_recipient_name),
    trim(_recipient_phone),
    trim(_delivery_address),
    trim(coalesce(_delivery_reference, '')),
    trim(coalesce(_package_type, 'Encomenda')),
    trim(coalesce(_package_description, '')),
    _package_quantity,
    trim(coalesce(_package_weight, '')),
    trim(coalesce(_package_size, '')),
    trim(coalesce(_notes, '')),
    _origin_zone_id,
    _destination_zone_id,
    v_settings.base_price,
    coalesce(v_zone.delivery_fee, 0),
    0,
    0,
    coalesce(v_settings.additional_fee, 0),
    v_total,
    trim(coalesce(_payment_method, 'Pagamento no ato da entrega')),
    'pendente',
    'solicitacao_recebida'
  )
  RETURNING id, tracking_code, total_price
  INTO v_delivery_id, v_tracking, v_total;

  INSERT INTO public.notifications (type, recipient, message, metadata)
  VALUES (
    'express_nova_entrega_externa',
    'admin',
    'Nova solicitação externa do Bazar do Bié Express: ' || v_tracking,
    jsonb_build_object(
      'delivery_id', v_delivery_id,
      'tracking_code', v_tracking
    )
  );

  RETURN QUERY SELECT v_delivery_id, v_tracking, v_total;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_external_express_delivery(
  text, text, text, text, text, text, text, text, text, text, integer,
  text, text, text, uuid, uuid, text
) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.create_external_express_delivery(
  text, text, text, text, text, text, text, text, text, text, integer,
  text, text, text, uuid, uuid, text
) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
