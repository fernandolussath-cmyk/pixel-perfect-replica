-- Save seller payment-method selections through a small SECURITY DEFINER RPC.
-- This keeps the seller update simple and avoids client-side/RLS/schema-cache issues.
-- Only the method names keche, iban and express are stored.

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
  SELECT user_id
    INTO v_owner
  FROM public.sellers
  WHERE id = _seller_id;

  IF v_owner IS NULL THEN
    RAISE EXCEPTION 'Conta de vendedor não encontrada.';
  END IF;

  IF coalesce(auth.role(), '') <> 'service_role'
     AND (auth.uid() IS NULL
       OR (auth.uid() IS DISTINCT FROM v_owner AND NOT public.has_role(auth.uid(), 'admin'))) THEN
    RAISE EXCEPTION 'Não tens permissão para alterar estes métodos de pagamento.';
  END IF;

  v_methods := ARRAY(
    SELECT m
    FROM unnest(COALESCE(_methods, ARRAY[]::text[])) AS m
    WHERE m IN ('keche', 'iban', 'express')
    GROUP BY m
    ORDER BY m
  );

  IF COALESCE(array_length(v_methods, 1), 0) > 3 THEN
    RAISE EXCEPTION 'Número inválido de métodos de pagamento.';
  END IF;

  UPDATE public.sellers
  SET payment_methods = v_methods
  WHERE id = _seller_id;

  RETURN v_methods;
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_seller_payment_methods(uuid, text[]) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
