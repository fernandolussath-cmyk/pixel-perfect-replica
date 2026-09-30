-- Bazar do Bie: create the services marketplace table used by /servicos.
-- Safe to run on an existing project. Existing products, sellers and other data
-- are not modified.

DO $$
BEGIN
  IF to_regclass('public.sellers') IS NULL THEN
    RAISE EXCEPTION
      'The public.sellers table is missing. Apply the initial Bazar do Bie schema to the correct Supabase project first.';
  END IF;
END
$$;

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

GRANT SELECT ON public.services TO anon, authenticated;
GRANT INSERT ON public.services TO authenticated;
GRANT UPDATE, DELETE ON public.services TO authenticated;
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
    OR seller_id IN (
      SELECT s.id FROM public.sellers s WHERE s.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Vendedor cria serviço pendente" ON public.services;
CREATE POLICY "Vendedor cria serviço pendente"
  ON public.services FOR INSERT TO authenticated
  WITH CHECK (
    seller_id IN (
      SELECT s.id
      FROM public.sellers s
      WHERE s.user_id = auth.uid()
        AND s.can_publish = true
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
    AND seller_id IN (
      SELECT s.id FROM public.sellers s WHERE s.user_id = auth.uid()
    )
  );

CREATE OR REPLACE FUNCTION public.touch_services_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS touch_services_updated_at ON public.services;
CREATE TRIGGER touch_services_updated_at
BEFORE UPDATE ON public.services
FOR EACH ROW EXECUTE FUNCTION public.touch_services_updated_at();

COMMENT ON TABLE public.services IS
  'Marketplace de serviços locais do Bazar do Bié.';

NOTIFY pgrst, 'reload schema';
