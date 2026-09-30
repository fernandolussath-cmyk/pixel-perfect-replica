-- Bazar do Bie: repair columns currently missing from the connected Supabase database.
-- Run this script in Supabase Dashboard > SQL Editor for the SAME project used by Lovable.
-- This script is safe to rerun.

BEGIN;

ALTER TABLE public.sellers
  ADD COLUMN IF NOT EXISTS payment_methods text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS payment_details jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS delivery_location text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_email text NOT NULL DEFAULT '';

-- The services marketplace was previously missing from the live schema.
CREATE TABLE IF NOT EXISTS public.services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES public.sellers(id) ON DELETE CASCADE,
  title text NOT NULL,
  category text NOT NULL,
  description text NOT NULL DEFAULT '',
  price_from numeric(14,2),
  pricing_details text NOT NULL DEFAULT '',
  municipality text NOT NULL DEFAULT '',
  contact_phone text NOT NULL DEFAULT '',
  travel_mode text NOT NULL DEFAULT 'ambos'
    CHECK (travel_mode IN ('desloca', 'recebe_clientes', 'ambos')),
  portfolio_urls text[] NOT NULL DEFAULT ARRAY[]::text[],
  is_available boolean NOT NULL DEFAULT true,
  availability_note text NOT NULL DEFAULT '',
  working_days text[] NOT NULL DEFAULT ARRAY[]::text[],
  working_hours text NOT NULL DEFAULT '',
  service_area text NOT NULL DEFAULT '',
  contact_email text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pendente'
    CHECK (status IN ('pendente', 'aprovado', 'rejeitado')),
  rejection_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS services_status_created_idx
  ON public.services (status, created_at DESC);
CREATE INDEX IF NOT EXISTS services_seller_idx
  ON public.services (seller_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.services TO authenticated;
GRANT SELECT ON public.services TO anon;
GRANT ALL ON public.services TO service_role;

ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Serviços aprovados públicos" ON public.services;
CREATE POLICY "Serviços aprovados públicos"
  ON public.services FOR SELECT TO anon
  USING (status = 'aprovado');

DROP POLICY IF EXISTS "Serviços visíveis ao autenticado" ON public.services;
CREATE POLICY "Serviços visíveis ao autenticado"
  ON public.services FOR SELECT TO authenticated
  USING (
    status = 'aprovado'
    OR public.has_role(auth.uid(), 'admin')
    OR seller_id IN (SELECT s.id FROM public.sellers s WHERE s.user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Vendedor cria serviço pendente" ON public.services;
CREATE POLICY "Vendedor cria serviço pendente"
  ON public.services FOR INSERT TO authenticated
  WITH CHECK (
    seller_id IN (
      SELECT s.id FROM public.sellers s
      WHERE s.user_id = auth.uid() AND s.can_publish = true
    )
    AND status = 'pendente'
  );

DROP POLICY IF EXISTS "Admin gere serviços" ON public.services;
CREATE POLICY "Admin gere serviços"
  ON public.services FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Vendedor apaga serviço pendente" ON public.services;
CREATE POLICY "Vendedor apaga serviço pendente"
  ON public.services FOR DELETE TO authenticated
  USING (
    status IN ('pendente', 'rejeitado')
    AND seller_id IN (SELECT s.id FROM public.sellers s WHERE s.user_id = auth.uid())
  );

CREATE OR REPLACE FUNCTION public.touch_services_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$;

DROP TRIGGER IF EXISTS touch_services_updated_at ON public.services;
CREATE TRIGGER touch_services_updated_at
BEFORE UPDATE ON public.services
FOR EACH ROW EXECUTE FUNCTION public.touch_services_updated_at();

COMMIT;

-- Tell PostgREST to refresh its schema cache so the API sees the new columns.
NOTIFY pgrst, 'reload schema';

-- Verify the columns exist after execution.
SELECT table_name, column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'sellers' AND column_name IN ('payment_methods', 'payment_details'))
    OR
    (table_name = 'products' AND column_name IN ('delivery_location', 'contact_email'))
  )
ORDER BY table_name, column_name;
