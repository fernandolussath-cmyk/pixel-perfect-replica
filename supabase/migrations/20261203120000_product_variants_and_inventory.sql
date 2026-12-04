-- Product variants: independent images, prices and inventory for up to 10 options.
BEGIN;

CREATE TABLE IF NOT EXISTS public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 120),
  image_url text NOT NULL CHECK (length(trim(image_url)) > 0),
  price numeric(14,2) NOT NULL CHECK (price >= 0),
  quantity integer NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  sold_count integer NOT NULL DEFAULT 0 CHECK (sold_count >= 0),
  position integer NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 9),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (product_id, position)
);

CREATE INDEX IF NOT EXISTS product_variants_product_active_idx
  ON public.product_variants(product_id, active, position);

ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.product_variants TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.product_variants TO authenticated;
DROP POLICY IF EXISTS "Public can read approved product variants" ON public.product_variants;
CREATE POLICY "Public can read approved product variants"
  ON public.product_variants FOR SELECT TO anon, authenticated
  USING (active AND EXISTS (
    SELECT 1 FROM public.products p
    WHERE p.id = product_id AND p.status IN ('aprovado','reservado')
  ));
DROP POLICY IF EXISTS "Sellers manage own product variants" ON public.product_variants;
CREATE POLICY "Sellers manage own product variants"
  ON public.product_variants FOR ALL TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.products p
    JOIN public.sellers s ON s.id = p.seller_id
    WHERE p.id = product_id AND s.user_id = auth.uid()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.products p
    JOIN public.sellers s ON s.id = p.seller_id
    WHERE p.id = product_id AND s.user_id = auth.uid()
  ));

ALTER TABLE public.product_reservations
  ADD COLUMN IF NOT EXISTS variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS variant_label_snapshot text;
ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS variant_label_snapshot text;

-- The previous JSONB-options migration may already have created variant_id
-- without a foreign key. Add the integrity constraints in either case.
DO $migration$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_reservations_variant_id_fkey' AND conrelid = 'public.product_reservations'::regclass) THEN
    ALTER TABLE public.product_reservations ADD CONSTRAINT product_reservations_variant_id_fkey
      FOREIGN KEY (variant_id) REFERENCES public.product_variants(id) ON DELETE SET NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sales_variant_id_fkey' AND conrelid = 'public.sales'::regclass) THEN
    ALTER TABLE public.sales ADD CONSTRAINT sales_variant_id_fkey
      FOREIGN KEY (variant_id) REFERENCES public.product_variants(id) ON DELETE SET NULL;
  END IF;
END;
$migration$;

CREATE INDEX IF NOT EXISTS product_reservations_variant_active_idx
  ON public.product_reservations(variant_id, status, expires_at)
  WHERE variant_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.enforce_variant_selection_for_orders()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NEW.variant_id IS NULL AND EXISTS (
    SELECT 1 FROM public.product_variants pv
    WHERE pv.product_id = NEW.product_id AND pv.active = true
  ) THEN
    RAISE EXCEPTION 'Este anúncio tem opções. Selecciona uma opção antes de reservar ou registar a venda.';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS require_variant_for_product_reservations ON public.product_reservations;
CREATE TRIGGER require_variant_for_product_reservations
  BEFORE INSERT OR UPDATE OF product_id, variant_id ON public.product_reservations
  FOR EACH ROW EXECUTE FUNCTION public.enforce_variant_selection_for_orders();

DROP TRIGGER IF EXISTS require_variant_for_sales ON public.sales;
CREATE TRIGGER require_variant_for_sales
  BEFORE INSERT OR UPDATE OF product_id, variant_id ON public.sales
  FOR EACH ROW EXECUTE FUNCTION public.enforce_variant_selection_for_orders();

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
  _affiliate_code text DEFAULT NULL
)
RETURNS TABLE(reservation_id uuid, expires_at timestamptz, remaining_quantity integer, unit_price numeric, delivery_fee numeric, delivery_included boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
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
  IF NOT EXISTS (SELECT 1 FROM public.seller_payment_methods spm WHERE spm.seller_id = v_product.seller_id AND spm.method = _payment_method) THEN
    RAISE EXCEPTION 'O método de pagamento escolhido não é aceite por este vendedor.';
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

-- Cart wrapper accepts mixed legacy products and variant products while keeping
-- each reservation inside one database transaction.
CREATE OR REPLACE FUNCTION public.reserve_product_cart_variants_with_contacts(
  _items jsonb, _buyer_name text, _buyer_phone text, _buyer_alternate_phone text,
  _buyer_address text, _public_landmarks text, _buyer_municipality text, _buyer_province text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_item jsonb;
  v_row record;
  v_results jsonb := '[]'::jsonb;
  v_affiliate text;
  v_variant_id uuid;
  v_product public.products%ROWTYPE;
  v_variant_label text;
BEGIN
  IF jsonb_typeof(_items) <> 'array' OR jsonb_array_length(_items) < 1 OR jsonb_array_length(_items) > 30 THEN
    RAISE EXCEPTION 'O carrinho deve conter entre 1 e 30 produtos.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(_items) x
    GROUP BY x->>'productId', COALESCE(NULLIF(x->>'variantId',''), 'legacy')
    HAVING count(*) > 1
  ) THEN RAISE EXCEPTION 'O carrinho contém a mesma opção mais de uma vez.'; END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(_items) ORDER BY value->>'productId', COALESCE(value->>'variantId','')
  LOOP
    v_variant_id := NULLIF(v_item->>'variantId','')::uuid;
    v_affiliate := NULLIF(upper(trim(COALESCE(v_item->>'affiliateCode',''))),'');
    SELECT * INTO v_product FROM public.products WHERE id=(v_item->>'productId')::uuid;
    IF NOT FOUND THEN RAISE EXCEPTION 'Um dos produtos do carrinho já não existe.'; END IF;
    v_variant_label := NULL;
    IF v_variant_id IS NOT NULL THEN SELECT label INTO v_variant_label FROM public.product_variants WHERE id=v_variant_id AND product_id=v_product.id AND active; END IF;
    IF v_variant_id IS NOT NULL THEN
      SELECT * INTO v_row FROM public.reserve_product_variant_with_contacts(
        (v_item->>'productId')::uuid, v_variant_id, _buyer_name, _buyer_phone, _buyer_alternate_phone,
        _buyer_address, _public_landmarks, v_item->>'paymentMethod', (v_item->>'quantity')::integer,
        _buyer_municipality, _buyer_province, v_affiliate
      );
    ELSE
      SELECT * INTO v_row FROM public.reserve_product_with_contacts(
        _product_id => (v_item->>'productId')::uuid,
        _buyer_name => _buyer_name,
        _buyer_phone => _buyer_phone,
        _buyer_address => _buyer_address,
        _public_landmarks => _public_landmarks,
        _payment_method => v_item->>'paymentMethod',
        _quantity => (v_item->>'quantity')::integer,
        _buyer_municipality => _buyer_municipality,
        _buyer_province => _buyer_province,
        _affiliate_code => v_affiliate,
        _buyer_alternate_phone => _buyer_alternate_phone
      );
    END IF;
    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'reservation_id',v_row.reservation_id,'expires_at',v_row.expires_at,
      'product_id',(v_item->>'productId')::uuid,'variant_id',v_variant_id,
      'unit_price',v_row.unit_price,'delivery_fee',v_row.delivery_fee,
      'delivery_included',v_row.delivery_included,'quantity',(v_item->>'quantity')::integer,
      'payment_method',v_item->>'paymentMethod',
      'product_name',v_product.name || CASE WHEN v_variant_label IS NOT NULL THEN ' — '||v_variant_label ELSE '' END,
      'seller_id',v_product.seller_id,
      'contact_phone',v_product.contact_phone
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
  v_variant public.product_variants%ROWTYPE;
  v_sale_id uuid;
  v_commission numeric(14,2);
  v_amount numeric(14,2);
  v_goods_amount numeric(14,2);
  v_unit_price numeric(14,2);
  v_delivery_fee numeric(14,2);
  v_affiliate_amount numeric(14,2);
BEGIN
  SELECT * INTO v_reservation FROM public.product_reservations WHERE id=_reservation_id AND seller_id=_seller_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido de compra não encontrado neste painel.'; END IF;
  SELECT * INTO v_product FROM public.products WHERE id=v_reservation.product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'O produto deste pedido já não existe.'; END IF;
  IF v_reservation.variant_id IS NOT NULL THEN
    SELECT * INTO v_variant FROM public.product_variants WHERE id=v_reservation.variant_id AND product_id=v_product.id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'A opção deste pedido já não existe.'; END IF;
  END IF;
  SELECT * INTO v_reservation FROM public.product_reservations WHERE id=_reservation_id AND seller_id=_seller_id FOR UPDATE;
  IF v_reservation.status <> 'active' THEN RAISE EXCEPTION 'Este pedido já foi confirmado, cancelado ou expirou.'; END IF;
  IF v_reservation.expires_at <= now() THEN RAISE EXCEPTION 'O prazo deste pedido expirou. O comprador deve fazer um novo pedido.'; END IF;
  IF v_product.status NOT IN ('aprovado','reservado') THEN RAISE EXCEPTION 'Este produto não está disponível para concluir o pedido.'; END IF;

  v_unit_price := COALESCE(NULLIF(v_reservation.unit_price_snapshot,0),CASE WHEN v_reservation.variant_id IS NOT NULL THEN v_variant.price ELSE v_product.price END);
  v_delivery_fee := COALESCE(v_reservation.delivery_fee_snapshot,0);
  v_goods_amount := round(v_unit_price*v_reservation.requested_quantity,2);
  v_amount := round(v_goods_amount+v_delivery_fee,2);
  v_commission := round(v_goods_amount*0.05,2);

  IF v_reservation.variant_id IS NOT NULL THEN
    IF v_variant.quantity < v_reservation.requested_quantity THEN RAISE EXCEPTION 'Stock insuficiente para confirmar a opção. Disponível: % unidade(s).',v_variant.quantity; END IF;
    UPDATE public.product_variants SET quantity=quantity-v_reservation.requested_quantity,
      sold_count=COALESCE(sold_count,0)+v_reservation.requested_quantity,updated_at=now()
    WHERE id=v_variant.id RETURNING quantity INTO remaining_quantity;
    UPDATE public.products SET quantity=(SELECT COALESCE(sum(quantity),0)::integer FROM public.product_variants WHERE product_id=v_product.id AND active),
      sold_count=COALESCE(sold_count,0)+v_reservation.requested_quantity,
      status=CASE WHEN (SELECT COALESCE(sum(quantity),0) FROM public.product_variants WHERE product_id=v_product.id AND active)>0 THEN 'aprovado' ELSE 'vendido' END,
      updated_at=now() WHERE id=v_product.id;
  ELSE
    IF COALESCE(v_product.quantity,0)<v_reservation.requested_quantity THEN RAISE EXCEPTION 'Stock insuficiente para confirmar este pedido. Existem % unidade(s).',COALESCE(v_product.quantity,0); END IF;
    UPDATE public.products SET quantity=quantity-v_reservation.requested_quantity,
      sold_count=COALESCE(sold_count,0)+v_reservation.requested_quantity,
      status=CASE WHEN quantity-v_reservation.requested_quantity<=0 THEN 'vendido' ELSE 'aprovado' END,
      updated_at=now() WHERE id=v_product.id RETURNING quantity INTO remaining_quantity;
  END IF;

  INSERT INTO public.sales(reservation_id,product_id,variant_id,variant_label_snapshot,seller_id,buyer_name,buyer_phone,buyer_alternate_phone,buyer_address,
    public_landmarks,payment_method,amount,delivery_fee_amount,quantity,sold_at,status)
  VALUES(v_reservation.id,v_product.id,v_reservation.variant_id,v_reservation.variant_label_snapshot,_seller_id,v_reservation.buyer_name,
    v_reservation.buyer_phone,v_reservation.buyer_alternate_phone,v_reservation.buyer_address,v_reservation.public_landmarks,
    v_reservation.payment_method,v_amount,v_delivery_fee,v_reservation.requested_quantity,now(),'registada')
  RETURNING id INTO v_sale_id;

  INSERT INTO public.commissions(sale_id,seller_id,percent,amount,status) VALUES(v_sale_id,_seller_id,5,v_commission,'pendente');

  IF v_reservation.affiliate_id IS NOT NULL AND v_reservation.affiliate_commission_percent_snapshot>0 THEN
    v_affiliate_amount:=round(v_goods_amount*v_reservation.affiliate_commission_percent_snapshot/100,2);
    INSERT INTO public.affiliate_commissions(affiliate_id,reservation_id,sale_id,product_id,product_name_snapshot,quantity,base_amount_kz,percent,amount_kz,status)
    VALUES(v_reservation.affiliate_id,v_reservation.id,v_sale_id,v_product.id,
      v_product.name || CASE WHEN v_reservation.variant_label_snapshot IS NOT NULL THEN ' — '||v_reservation.variant_label_snapshot ELSE '' END,
      v_reservation.requested_quantity,v_goods_amount,v_reservation.affiliate_commission_percent_snapshot,v_affiliate_amount,'aguarda_entrega');
  END IF;

  UPDATE public.product_reservations SET status='confirmed',resolved_at=now() WHERE id=v_reservation.id AND status='active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Este pedido já foi processado por outra operação.'; END IF;

  INSERT INTO public.notifications(type,message,metadata)
  VALUES('produto_vendido','Venda confirmada: '||v_reservation.requested_quantity||' unidade(s) de '||v_product.name||
    CASE WHEN v_reservation.variant_label_snapshot IS NOT NULL THEN ' — '||v_reservation.variant_label_snapshot ELSE '' END,
    jsonb_build_object('product_id',v_product.id,'variant_id',v_reservation.variant_id,'variant_name',v_reservation.variant_label_snapshot,
      'reservation_id',v_reservation.id,'sale_id',v_sale_id,'seller_id',_seller_id,'buyer_name',v_reservation.buyer_name,
      'quantity',v_reservation.requested_quantity,'amount',v_amount,'delivery_fee_amount',v_delivery_fee,'remaining_quantity',remaining_quantity));
  INSERT INTO public.notifications(type,message,metadata)
  VALUES('comissao_pendente','Comissão pendente de '||v_commission||' Kz',jsonb_build_object('sale_id',v_sale_id,'seller_id',_seller_id,'amount',v_commission,'quantity',v_reservation.requested_quantity));

  sale_id:=v_sale_id; commission_amount:=v_commission; RETURN NEXT;
END;
$function$;

CREATE OR REPLACE FUNCTION public.register_product_variant_sale(
  _product_id uuid, _variant_id uuid, _seller_id uuid, _quantity integer, _amount numeric,
  _buyer_name text, _buyer_phone text, _buyer_address text, _public_landmarks text, _payment_method text
)
RETURNS TABLE(sale_id uuid, commission_amount numeric, remaining_quantity integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_product public.products%ROWTYPE;
  v_variant public.product_variants%ROWTYPE;
  v_sale_id uuid;
  v_commission numeric(14,2);
  v_pending integer := 0;
BEGIN
  IF _quantity IS NULL OR _quantity < 1 OR _amount IS NULL OR _amount <= 0 THEN
    RAISE EXCEPTION 'Indica uma quantidade e um valor de venda válidos.';
  END IF;
  IF length(trim(COALESCE(_buyer_name,''))) < 2 THEN RAISE EXCEPTION 'Indica o nome do comprador.'; END IF;
  IF COALESCE(_payment_method,'') NOT IN ('keche','iban','express','outro') THEN RAISE EXCEPTION 'Escolhe uma forma de pagamento válida.'; END IF;

  SELECT * INTO v_product FROM public.products WHERE id=_product_id AND seller_id=_seller_id FOR UPDATE;
  IF NOT FOUND OR v_product.status <> 'aprovado' THEN RAISE EXCEPTION 'Produto não encontrado ou indisponível.'; END IF;
  SELECT * INTO v_variant FROM public.product_variants
    WHERE id=_variant_id AND product_id=v_product.id AND active=true FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'A opção seleccionada não existe ou está inactiva.'; END IF;
  SELECT COALESCE(sum(requested_quantity),0)::integer INTO v_pending
    FROM public.product_reservations
    WHERE variant_id=v_variant.id AND status='active' AND expires_at>now();
  IF v_variant.quantity-v_pending < _quantity THEN
    RAISE EXCEPTION 'Stock disponível para venda directa: % unidade(s). Existem pedidos reservados.',GREATEST(v_variant.quantity-v_pending,0);
  END IF;

  INSERT INTO public.sales(product_id,variant_id,variant_label_snapshot,seller_id,buyer_name,buyer_phone,buyer_address,
    public_landmarks,payment_method,amount,quantity,sold_at,status)
  VALUES(v_product.id,v_variant.id,v_variant.label,_seller_id,trim(_buyer_name),
    NULLIF(trim(COALESCE(_buyer_phone,'')),''),NULLIF(trim(COALESCE(_buyer_address,'')),''),
    NULLIF(trim(COALESCE(_public_landmarks,'')),''),_payment_method,_amount,_quantity,now(),'registada')
  RETURNING id INTO v_sale_id;

  v_commission:=round(_amount*0.05,2);
  INSERT INTO public.commissions(sale_id,seller_id,percent,amount,status)
  VALUES(v_sale_id,_seller_id,5,v_commission,'pendente');

  UPDATE public.product_variants SET quantity=quantity-_quantity,sold_count=COALESCE(sold_count,0)+_quantity,updated_at=now()
    WHERE id=v_variant.id RETURNING quantity INTO remaining_quantity;
  UPDATE public.products SET quantity=(SELECT COALESCE(sum(quantity),0)::integer FROM public.product_variants WHERE product_id=v_product.id AND active),
    sold_count=COALESCE(sold_count,0)+_quantity,
    status=CASE WHEN (SELECT COALESCE(sum(quantity),0) FROM public.product_variants WHERE product_id=v_product.id AND active)>0 THEN 'aprovado' ELSE 'vendido' END,
    updated_at=now() WHERE id=v_product.id;

  INSERT INTO public.notifications(type,message,metadata)
  VALUES('produto_vendido','Venda registada: '||_quantity||' unidade(s) de '||v_product.name||' — '||v_variant.label,
    jsonb_build_object('product_id',v_product.id,'variant_id',v_variant.id,'variant_name',v_variant.label,
      'sale_id',v_sale_id,'seller_id',_seller_id,'buyer_name',trim(_buyer_name),'quantity',_quantity,
      'amount',_amount,'remaining_quantity',remaining_quantity));
  INSERT INTO public.notifications(type,message,metadata)
  VALUES('comissao_pendente','Comissão pendente de '||v_commission||' Kz',
    jsonb_build_object('sale_id',v_sale_id,'seller_id',_seller_id,'amount',v_commission,'quantity',_quantity));

  sale_id:=v_sale_id; commission_amount:=v_commission; RETURN NEXT;
END;
$function$;

REVOKE ALL ON FUNCTION public.register_product_variant_sale(uuid,uuid,uuid,integer,numeric,text,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.register_product_variant_sale(uuid,uuid,uuid,integer,numeric,text,text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.reserve_product_variant_with_contacts(uuid,uuid,text,text,text,text,text,text,integer,text,text,text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_product_cart_variants_with_contacts(jsonb,text,text,text,text,text,text,text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.confirm_product_reservation(uuid,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_product_reservation(uuid,uuid) TO service_role;
COMMENT ON FUNCTION public.reserve_product_cart_variants_with_contacts(jsonb,text,text,text,text,text,text,text) IS 'bazar-product-variants-inventory-v1';
NOTIFY pgrst, 'reload schema';
COMMIT;
