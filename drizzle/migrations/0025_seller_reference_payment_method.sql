-- Enable platform-managed advance payment by reference as a seller-selectable method.
-- This keeps the seller's product publication settings and checkout validation aligned.

INSERT INTO public.payment_methods (code, name, active, sort_order)
VALUES ('reference', 'Pagamento antecipado por referência (Bazar do Bié)', true, 4)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name, active = EXCLUDED.active, sort_order = EXCLUDED.sort_order;

ALTER TABLE public.seller_payment_methods
  DROP CONSTRAINT IF EXISTS seller_payment_methods_method_check;

ALTER TABLE public.seller_payment_methods
  ADD CONSTRAINT seller_payment_methods_method_check
  CHECK (method IN ('keche', 'iban', 'express', 'reference'));

CREATE OR REPLACE FUNCTION public.save_seller_payment_methods(
  _seller_id uuid,
  _methods text[]
)
RETURNS text[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_owner uuid;
  v_methods text[];
BEGIN
  SELECT user_id INTO v_owner FROM public.sellers WHERE id = _seller_id;
  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Conta de vendedor não encontrada.';
  END IF;
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND (auth.uid() IS NULL OR (auth.uid() IS DISTINCT FROM v_owner AND NOT public.has_role(auth.uid(), 'admin'))) THEN
    RAISE EXCEPTION 'Não tens permissão para alterar estes métodos de pagamento.';
  END IF;

  SELECT COALESCE(array_agg(method ORDER BY method), ARRAY[]::text[])
  INTO v_methods
  FROM (
    SELECT DISTINCT m AS method
    FROM unnest(COALESCE(_methods, ARRAY[]::text[])) AS x(m)
    WHERE m IN ('keche', 'iban', 'express', 'reference')
  ) valid_methods;

  DELETE FROM public.seller_payment_methods WHERE seller_id = _seller_id;
  INSERT INTO public.seller_payment_methods (seller_id, method)
  SELECT _seller_id, m FROM unnest(v_methods) AS x(m);

  UPDATE public.sellers SET payment_methods = v_methods WHERE id = _seller_id;
  RETURN v_methods;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.save_seller_payment_methods(uuid, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_seller_payment_methods(uuid, text[]) TO service_role;

NOTIFY pgrst, 'reload schema';
