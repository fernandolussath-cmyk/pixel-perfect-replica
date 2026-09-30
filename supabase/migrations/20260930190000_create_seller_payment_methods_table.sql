-- Authoritative seller payment-method storage for Lovable/Supabase.
-- Each row represents one method selected by a seller.
-- Only method names are stored; no account numbers or financial credentials.

ALTER TABLE public.sellers
  ADD COLUMN IF NOT EXISTS payment_methods text[] NOT NULL DEFAULT ARRAY[]::text[];

CREATE TABLE IF NOT EXISTS public.seller_payment_methods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES public.sellers(id) ON DELETE CASCADE,
  method text NOT NULL CHECK (method IN ('keche', 'iban', 'express')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (seller_id, method)
);

CREATE INDEX IF NOT EXISTS seller_payment_methods_seller_id_idx
  ON public.seller_payment_methods (seller_id);

ALTER TABLE public.seller_payment_methods ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON public.seller_payment_methods TO authenticated;
GRANT ALL ON public.seller_payment_methods TO service_role;

DROP POLICY IF EXISTS "Seller reads own payment methods" ON public.seller_payment_methods;
CREATE POLICY "Seller reads own payment methods"
  ON public.seller_payment_methods
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.sellers s
      WHERE s.id = seller_payment_methods.seller_id
        AND s.user_id = auth.uid()
    )
    OR public.has_role(auth.uid(), 'admin')
  );

DROP POLICY IF EXISTS "Seller inserts own payment methods" ON public.seller_payment_methods;
CREATE POLICY "Seller inserts own payment methods"
  ON public.seller_payment_methods
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.sellers s
      WHERE s.id = seller_payment_methods.seller_id
        AND s.user_id = auth.uid()
    )
    OR public.has_role(auth.uid(), 'admin')
  );

DROP POLICY IF EXISTS "Seller deletes own payment methods" ON public.seller_payment_methods;
CREATE POLICY "Seller deletes own payment methods"
  ON public.seller_payment_methods
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.sellers s
      WHERE s.id = seller_payment_methods.seller_id
        AND s.user_id = auth.uid()
    )
    OR public.has_role(auth.uid(), 'admin')
  );

-- Migrate any selections already stored in sellers.payment_methods.
INSERT INTO public.seller_payment_methods (seller_id, method)
SELECT s.id, m.method
FROM public.sellers s
CROSS JOIN LATERAL unnest(COALESCE(s.payment_methods, ARRAY[]::text[])) AS m(method)
WHERE m.method IN ('keche', 'iban', 'express')
ON CONFLICT (seller_id, method) DO NOTHING;

-- Rebuild the canonical array from the new table so both representations agree.
UPDATE public.sellers s
SET payment_methods = COALESCE((
  SELECT array_agg(spm.method ORDER BY spm.method)
  FROM public.seller_payment_methods spm
  WHERE spm.seller_id = s.id
), ARRAY[]::text[]);

-- Atomic save: replaces the seller's complete selection in the dedicated table
-- and mirrors it to sellers.payment_methods.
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
  SELECT user_id INTO v_owner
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
    SELECT DISTINCT m
    FROM unnest(COALESCE(_methods, ARRAY[]::text[])) AS m
    WHERE m IN ('keche', 'iban', 'express')
    ORDER BY m
  );

  DELETE FROM public.seller_payment_methods
  WHERE seller_id = _seller_id;

  INSERT INTO public.seller_payment_methods (seller_id, method)
  SELECT _seller_id, m
  FROM unnest(v_methods) AS m;

  UPDATE public.sellers
  SET payment_methods = v_methods
  WHERE id = _seller_id;

  RETURN v_methods;
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_seller_payment_methods(uuid, text[]) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
