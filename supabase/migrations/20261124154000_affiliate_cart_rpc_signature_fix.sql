-- Correct cart checkout wrapper to use the existing five-argument reservation RPC.
BEGIN;

CREATE OR REPLACE FUNCTION public.reserve_product_cart_with_affiliates(
  _items jsonb,
  _buyer_name text,
  _buyer_phone text,
  _buyer_address text,
  _public_landmarks text,
  _buyer_municipality text,
  _buyer_province text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_result jsonb;
  v_row jsonb;
  v_code text;
  v_affiliate_id uuid;
  v_percent numeric(5,2);
BEGIN
  v_result := public.reserve_product_cart(
    _items, _buyer_name, _buyer_phone, _buyer_address, _public_landmarks,
    _buyer_municipality, _buyer_province
  );

  FOR v_row IN SELECT value FROM jsonb_array_elements(v_result)
  LOOP
    SELECT upper(trim(COALESCE(item.value->>'affiliateCode', '')))
      INTO v_code
    FROM jsonb_array_elements(_items) AS item(value)
    WHERE item.value->>'productId' = v_row->>'product_id'
    LIMIT 1;

    IF COALESCE(v_code, '') <> '' THEN
      SELECT a.id, p.affiliate_commission_percent
        INTO v_affiliate_id, v_percent
      FROM public.affiliates a
      JOIN public.products p ON p.id = (v_row->>'product_id')::uuid
      WHERE upper(a.code) = v_code
        AND a.status = 'active'
        AND p.affiliate_enabled = true
        AND p.affiliate_commission_percent > 0
      LIMIT 1;

      IF v_affiliate_id IS NOT NULL THEN
        UPDATE public.product_reservations
        SET affiliate_id = v_affiliate_id,
            affiliate_code_snapshot = v_code,
            affiliate_commission_percent_snapshot = v_percent
        WHERE id = (v_row->>'reservation_id')::uuid;
      END IF;
    END IF;
    v_affiliate_id := NULL;
    v_percent := NULL;
    v_code := NULL;
  END LOOP;

  RETURN v_result;
END;
$$;

GRANT EXECUTE ON FUNCTION public.reserve_product_cart_with_affiliates(jsonb,text,text,text,text,text,text) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
