-- Bazar do Bié — instalação definitiva dos métodos de pagamento.
-- Execute ESTE ficheiro uma vez no SQL Editor do mesmo projeto Supabase
-- ligado ao Lovable (project ref: gkvscjsrqhozbvofwsno).
-- Depois atualize a página do Lovable.

BEGIN;

-- 1) Coluna na tabela de vendedores.
ALTER TABLE public.sellers
  ADD COLUMN IF NOT EXISTS payment_methods text[] NOT NULL DEFAULT ARRAY[]::text[];

-- 2) Tabela dedicada, no MESMO banco onde products/sellers estão guardados.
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
  ON public.seller_payment_methods FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1 FROM public.sellers s
      WHERE s.id = seller_payment_methods.seller_id
        AND s.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Seller inserts own payment methods" ON public.seller_payment_methods;
CREATE POLICY "Seller inserts own payment methods"
  ON public.seller_payment_methods FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1 FROM public.sellers s
      WHERE s.id = seller_payment_methods.seller_id
        AND s.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Seller deletes own payment methods" ON public.seller_payment_methods;
CREATE POLICY "Seller deletes own payment methods"
  ON public.seller_payment_methods FOR DELETE TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR EXISTS (
      SELECT 1 FROM public.sellers s
      WHERE s.id = seller_payment_methods.seller_id
        AND s.user_id = auth.uid()
    )
  );

-- 3) Migrar seleções antigas, quando existirem.
INSERT INTO public.seller_payment_methods (seller_id, method)
SELECT s.id, m.method
FROM public.sellers s
CROSS JOIN LATERAL unnest(COALESCE(s.payment_methods, ARRAY[]::text[])) AS m(method)
WHERE m.method IN ('keche', 'iban', 'express')
ON CONFLICT (seller_id, method) DO NOTHING;

-- 4) Função utilizada pelo painel para substituir a seleção de uma só vez.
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
       OR (auth.uid() IS DISTINCT FROM v_owner
           AND NOT public.has_role(auth.uid(), 'admin'))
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

COMMIT;

-- Recarregar o cache de esquema usado pelo PostgREST/Lovable.
NOTIFY pgrst, 'reload schema';

-- Confirmação visual: devem aparecer payment_methods e seller_payment_methods.
SELECT 'COLUMN' AS item, column_name AS value
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'sellers'
  AND column_name = 'payment_methods'
UNION ALL
SELECT 'TABLE' AS item, table_name AS value
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name = 'seller_payment_methods';
