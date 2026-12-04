ALTER TABLE public.products ADD COLUMN variants jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.product_reservations ADD COLUMN variant_id uuid, ADD COLUMN variant_name_snapshot text;
ALTER TABLE public.sales ADD COLUMN variant_id uuid, ADD COLUMN variant_name_snapshot text;
CREATE FUNCTION public.valid_product_variants(_variants jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE v jsonb; ids text[] := '{}';
BEGIN
 IF jsonb_typeof(_variants) <> 'array' OR jsonb_array_length(_variants)>10 THEN RETURN false; END IF;
 FOR v IN SELECT value FROM jsonb_array_elements(_variants) LOOP
  IF jsonb_typeof(v) <> 'object' OR coalesce(v->>'id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' OR length(trim(coalesce(v->>'name',''))) NOT BETWEEN 1 AND 80 OR jsonb_typeof(v->'price') IS DISTINCT FROM 'number' THEN RETURN false; END IF;
  IF (v->>'price')::numeric <0 OR (v->>'price')::numeric>1000000000 OR round((v->>'price')::numeric,2)<>(v->>'price')::numeric OR (v->>'id') = ANY(ids) THEN RETURN false; END IF;
  ids := array_append(ids,v->>'id');
 END LOOP;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.valid_product_variants(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.valid_product_variants(jsonb) TO authenticated,service_role;
ALTER TABLE public.products ADD CONSTRAINT products_valid_variants CHECK(public.valid_product_variants(variants));
CREATE FUNCTION public.snapshot_product_option() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p public.products%ROWTYPE; selected text; v jsonb;
BEGIN
 SELECT * INTO p FROM public.products WHERE id=NEW.product_id FOR UPDATE;
 selected := nullif(current_setting('bazar.checkout_options',true),'')::jsonb->>NEW.product_id::text;
 IF jsonb_array_length(p.variants)>0 THEN
  SELECT value INTO v FROM jsonb_array_elements(p.variants) WHERE value->>'id'=selected;
  IF v IS NULL THEN RAISE EXCEPTION 'Escolhe uma opção válida para este produto.'; END IF;
  NEW.variant_id := (v->>'id')::uuid;
  NEW.variant_name_snapshot := v->>'name';
  NEW.unit_price_snapshot := (v->>'price')::numeric;
 ELSIF selected IS NOT NULL THEN RAISE EXCEPTION 'Esta opção já não está disponível.';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.snapshot_product_option() FROM PUBLIC;
CREATE TRIGGER snapshot_product_option BEFORE INSERT ON public.product_reservations FOR EACH ROW EXECUTE FUNCTION public.snapshot_product_option();
CREATE FUNCTION public.copy_sale_product_option() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.reservation_id IS NOT NULL THEN
 SELECT r.variant_id,r.variant_name_snapshot INTO NEW.variant_id,NEW.variant_name_snapshot FROM public.product_reservations r WHERE r.id=NEW.reservation_id;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.copy_sale_product_option() FROM PUBLIC;
CREATE TRIGGER copy_sale_product_option BEFORE INSERT ON public.sales FOR EACH ROW EXECUTE FUNCTION public.copy_sale_product_option();
CREATE FUNCTION public.reserve_product_with_option(_product_id uuid,_buyer_name text,_buyer_phone text,_buyer_address text,_public_landmarks text,_payment_method text,_quantity integer,_buyer_municipality text,_buyer_province text,_affiliate_code text DEFAULT NULL,_buyer_alternate_phone text DEFAULT NULL,_variant_id uuid DEFAULT NULL)
RETURNS TABLE(reservation_id uuid,expires_at timestamptz,remaining_quantity integer,unit_price numeric,delivery_fee numeric,delivery_included boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; old_setting text;
BEGIN
 old_setting:=coalesce(current_setting('bazar.checkout_options',true),'');
 PERFORM set_config('bazar.checkout_options',jsonb_build_object(_product_id::text,_variant_id)::text,true);
 FOR r IN SELECT * FROM public.reserve_product_with_contacts(_product_id,_buyer_name,_buyer_phone,_buyer_address,_public_landmarks,_payment_method,_quantity,_buyer_municipality,_buyer_province,_affiliate_code,_buyer_alternate_phone) LOOP
 RETURN QUERY SELECT r.reservation_id,r.expires_at,r.remaining_quantity,pr.unit_price_snapshot,r.delivery_fee,r.delivery_included FROM public.product_reservations pr WHERE pr.id=r.reservation_id;
 END LOOP;
 PERFORM set_config('bazar.checkout_options',old_setting,true);
END $$;
REVOKE ALL ON FUNCTION public.reserve_product_with_option(uuid,text,text,text,text,text,integer,text,text,text,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_product_with_option(uuid,text,text,text,text,text,integer,text,text,text,text,uuid) TO service_role;
CREATE FUNCTION public.reserve_product_cart_with_options(_items jsonb,_buyer_name text,_buyer_phone text,_buyer_address text,_public_landmarks text,_buyer_municipality text,_buyer_province text,_buyer_alternate_phone text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE item jsonb; r record; p public.products%ROWTYPE; result jsonb:='[]';
BEGIN
 IF jsonb_typeof(_items)<>'array' OR jsonb_array_length(_items) NOT BETWEEN 1 AND 30 THEN RAISE EXCEPTION 'O carrinho deve conter entre 1 e 30 opções.'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(_items) v GROUP BY v->>'productId',coalesce(v->>'variantId','') HAVING count(*)>1) THEN RAISE EXCEPTION 'O carrinho contém opções duplicadas.'; END IF;
 -- Stable locking order protects a cart containing several options of one product.
 FOR item IN SELECT value FROM jsonb_array_elements(_items) ORDER BY value->>'productId',value->>'variantId' LOOP
 SELECT * INTO p FROM public.products WHERE id=(item->>'productId')::uuid FOR UPDATE;
 FOR r IN SELECT * FROM public.reserve_product_with_option(p.id,_buyer_name,_buyer_phone,_buyer_address,_public_landmarks,item->>'paymentMethod',(item->>'quantity')::integer,_buyer_municipality,_buyer_province,item->>'affiliateCode',_buyer_alternate_phone,nullif(item->>'variantId','')::uuid) LOOP
 result:=result||jsonb_build_array(jsonb_build_object('reservation_id',r.reservation_id,'expires_at',r.expires_at,'product_id',p.id,'product_name',p.name,'variant_id',item->>'variantId','unit_price',r.unit_price,'delivery_fee',r.delivery_fee,'delivery_included',r.delivery_included,'quantity',(item->>'quantity')::integer,'seller_id',p.seller_id,'contact_phone',p.contact_phone,'payment_method',item->>'paymentMethod','remaining_quantity',r.remaining_quantity));
 END LOOP;
 END LOOP;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.reserve_product_cart_with_options(jsonb,text,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_product_cart_with_options(jsonb,text,text,text,text,text,text,text) TO service_role;