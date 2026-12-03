ALTER TABLE public.product_reservations ADD COLUMN buyer_alternate_phone text;
ALTER TABLE public.sales ADD COLUMN buyer_alternate_phone text;

CREATE FUNCTION public.normalize_buyer_contact_phone(_phone text, _required boolean DEFAULT false)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE v_digits text;
BEGIN
  IF _phone IS NULL OR btrim(_phone) = '' THEN
    IF _required THEN RAISE EXCEPTION 'Indica o WhatsApp / telefone principal.'; END IF;
    RETURN NULL;
  END IF;
  IF length(_phone) > 40 OR _phone !~ '^[+0-9[:space:]().-]+$' THEN RAISE EXCEPTION 'Indica um telefone angolano válido.'; END IF;
  v_digits := regexp_replace(_phone, '[^0-9]', '', 'g');
  IF v_digits LIKE '00244%' THEN v_digits := substr(v_digits, 6);
  ELSIF v_digits LIKE '244%' THEN v_digits := substr(v_digits, 4); END IF;
  IF v_digits !~ '^9[0-9]{8}$' THEN RAISE EXCEPTION 'Indica um telefone angolano válido.'; END IF;
  RETURN '244' || v_digits;
END $$;
REVOKE ALL ON FUNCTION public.normalize_buyer_contact_phone(text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.normalize_buyer_contact_phone(text,boolean) TO service_role;

CREATE FUNCTION public.reserve_product_with_contacts(
  _product_id uuid, _buyer_name text, _buyer_phone text, _buyer_address text,
  _public_landmarks text, _payment_method text, _quantity integer,
  _buyer_municipality text, _buyer_province text, _affiliate_code text DEFAULT NULL,
  _buyer_alternate_phone text DEFAULT NULL
) RETURNS TABLE(reservation_id uuid, expires_at timestamptz, remaining_quantity integer, unit_price numeric, delivery_fee numeric, delivery_included boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_row record; v_primary text; v_alternate text;
BEGIN
  v_primary := public.normalize_buyer_contact_phone(_buyer_phone, true);
  v_alternate := public.normalize_buyer_contact_phone(_buyer_alternate_phone);
  FOR v_row IN SELECT * FROM public.reserve_product_with_affiliate(_product_id,_buyer_name,v_primary,_buyer_address,_public_landmarks,_payment_method,_quantity,_buyer_municipality,_buyer_province,_affiliate_code)
  LOOP
    UPDATE public.product_reservations SET buyer_alternate_phone = v_alternate WHERE id = v_row.reservation_id;
    RETURN QUERY SELECT v_row.reservation_id,v_row.expires_at,v_row.remaining_quantity,v_row.unit_price,v_row.delivery_fee,v_row.delivery_included;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.reserve_product_with_contacts(uuid,text,text,text,text,text,integer,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_product_with_contacts(uuid,text,text,text,text,text,integer,text,text,text,text) TO service_role;

CREATE FUNCTION public.reserve_product_cart_with_contacts(
  _items jsonb, _buyer_name text, _buyer_phone text, _buyer_address text,
  _public_landmarks text, _buyer_municipality text, _buyer_province text,
  _buyer_alternate_phone text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_result jsonb; v_primary text; v_alternate text;
BEGIN
  v_primary := public.normalize_buyer_contact_phone(_buyer_phone, true);
  v_alternate := public.normalize_buyer_contact_phone(_buyer_alternate_phone);
  v_result := public.reserve_product_cart_with_affiliates(_items,_buyer_name,v_primary,_buyer_address,_public_landmarks,_buyer_municipality,_buyer_province);
  UPDATE public.product_reservations SET buyer_alternate_phone = v_alternate
  WHERE id IN (SELECT (value->>'reservation_id')::uuid FROM jsonb_array_elements(v_result));
  RETURN v_result;
END $$;
REVOKE ALL ON FUNCTION public.reserve_product_cart_with_contacts(jsonb,text,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_product_cart_with_contacts(jsonb,text,text,text,text,text,text,text) TO service_role;

CREATE FUNCTION public.copy_sale_alternate_contact() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.reservation_id IS NOT NULL THEN
    SELECT r.buyer_alternate_phone INTO NEW.buyer_alternate_phone
    FROM public.product_reservations r WHERE r.id = NEW.reservation_id AND r.seller_id = NEW.seller_id AND r.product_id = NEW.product_id;
  ELSIF NEW.buyer_alternate_phone IS NOT NULL THEN
    NEW.buyer_alternate_phone := public.normalize_buyer_contact_phone(NEW.buyer_alternate_phone);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.copy_sale_alternate_contact() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.copy_sale_alternate_contact() TO service_role;
CREATE TRIGGER copy_sale_alternate_contact BEFORE INSERT OR UPDATE OF reservation_id,buyer_alternate_phone ON public.sales FOR EACH ROW EXECUTE FUNCTION public.copy_sale_alternate_contact();
ALTER TABLE public.product_reservations ADD CONSTRAINT buyer_alternate_phone_format CHECK (buyer_alternate_phone IS NULL OR buyer_alternate_phone ~ '^2449[0-9]{8}$');
ALTER TABLE public.sales ADD CONSTRAINT buyer_alternate_phone_format CHECK (buyer_alternate_phone IS NULL OR buyer_alternate_phone ~ '^2449[0-9]{8}$');