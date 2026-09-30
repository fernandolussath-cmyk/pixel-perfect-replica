-- Bazar do Bie: authoritative payment-method schema.
-- Stores method names only. No phone numbers, IBANs, account numbers, PINs,
-- credentials, or other financial destination details.

BEGIN;

-- Seller-level summary column (kept in sync with the dedicated table).
ALTER TABLE public.sellers
  ADD COLUMN IF NOT EXISTS payment_methods text[] NOT NULL DEFAULT ARRAY[]::text[];

COMMENT ON COLUMN public.sellers.payment_methods IS
  'Payment methods accepted by the seller: keche, iban, express. Method names only.';

-- Canonical catalogue of methods available in the marketplace.
CREATE TABLE IF NOT EXISTS public.payment_methods (
  code text PRIMARY KEY,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0
);

INSERT INTO public.payment_methods (code, name, active, sort_order)
VALUES
  ('keche', 'Keche', true, 1),
  ('iban', 'Transferência bancária', true, 2),
  ('express', 'Multicaixa Express', true, 3)
ON CONFLICT (code) DO UPDATE
SET name = EXCLUDED.name,
    active = EXCLUDED.active,
    sort_order = EXCLUDED.sort_order;

-- One row per seller + accepted method.
CREATE TABLE IF NOT EXISTS public.seller_payment_methods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES public.sellers(id) ON DELETE CASCADE,
  method text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT seller_payment_methods_method_check
    CHECK (method IN ('keche', 'iban', 'express')),
  CONSTRAINT seller_payment_methods_seller_method_key
    UNIQUE (seller_id, method)
);

CREATE INDEX IF NOT EXISTS seller_payment_methods_seller_id_idx
  ON public.seller_payment_methods (seller_id);

ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_payment_methods ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.payment_methods TO anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.seller_payment_methods TO authenticated;
GRANT ALL ON public.seller_payment_methods TO service_role;

DROP POLICY IF EXISTS "Public reads active payment methods" ON public.payment_methods;
CREATE POLICY "Public reads active payment methods"
  ON public.payment_methods
  FOR SELECT
  USING (active = true);

DROP POLICY IF EXISTS "Seller reads own payment methods" ON public.seller_payment_methods;
CREATE POLICY "Seller reads own payment methods"
  ON public.seller_payment_methods
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1
      FROM public.sellers s
      WHERE s.id = seller_payment_methods.seller_id
        AND s.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Seller inserts own payment methods" ON public.seller_payment_methods;
CREATE POLICY "Seller inserts own payment methods"
  ON public.seller_payment_methods
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1
      FROM public.sellers s
      WHERE s.id = seller_payment_methods.seller_id
        AND s.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Seller deletes own payment methods" ON public.seller_payment_methods;
CREATE POLICY "Seller deletes own payment methods"
  ON public.seller_payment_methods
  FOR DELETE TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1
      FROM public.sellers s
      WHERE s.id = seller_payment_methods.seller_id
        AND s.user_id = auth.uid()
    )
  );

-- Backfill any existing seller selections into the dedicated table.
INSERT INTO public.seller_payment_methods (seller_id, method)
SELECT s.id, m.method
FROM public.sellers s
CROSS JOIN LATERAL unnest(COALESCE(s.payment_methods, ARRAY[]::text[])) AS m(method)
WHERE m.method IN ('keche', 'iban', 'express')
ON CONFLICT (seller_id, method) DO NOTHING;

-- Rebuild the seller summary column from the dedicated table.
UPDATE public.sellers s
SET payment_methods = COALESCE((
  SELECT array_agg(spm.method ORDER BY spm.method)
  FROM public.seller_payment_methods spm
  WHERE spm.seller_id = s.id
), ARRAY[]::text[]);

-- Atomic server-side save used by the seller panel.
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
     AND (
       auth.uid() IS NULL
       OR (
         auth.uid() IS DISTINCT FROM v_owner
         AND NOT public.has_role(auth.uid(), 'admin')
       )
     ) THEN
    RAISE EXCEPTION 'Não tens permissão para alterar estes métodos de pagamento.';
  END IF;

  SELECT COALESCE(array_agg(method ORDER BY method), ARRAY[]::text[])
  INTO v_methods
  FROM (
    SELECT DISTINCT m AS method
    FROM unnest(COALESCE(_methods, ARRAY[]::text[])) AS x(m)
    WHERE m IN ('keche', 'iban', 'express')
  ) valid_methods;

  DELETE FROM public.seller_payment_methods
  WHERE seller_id = _seller_id;

  INSERT INTO public.seller_payment_methods (seller_id, method)
  SELECT _seller_id, m
  FROM unnest(v_methods) AS x(m);

  UPDATE public.sellers
  SET payment_methods = v_methods
  WHERE id = _seller_id;

  RETURN v_methods;
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_seller_payment_methods(uuid, text[])
  TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
