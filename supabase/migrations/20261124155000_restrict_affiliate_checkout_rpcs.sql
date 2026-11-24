-- Keep privileged affiliate reservation wrappers callable only by server code.
BEGIN;
REVOKE ALL ON FUNCTION public.reserve_product_with_affiliate(uuid,text,text,text,text,text,integer,text,text,text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reserve_product_cart_with_affiliates(jsonb,text,text,text,text,text,text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_product_with_affiliate(uuid,text,text,text,text,text,integer,text,text,text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.reserve_product_cart_with_affiliates(jsonb,text,text,text,text,text,text)
  TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
