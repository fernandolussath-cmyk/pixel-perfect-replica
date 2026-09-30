-- Services marketplace for independent professionals.
-- This migration expects the initial Bazar do Bié schema (public.sellers) to exist.
CREATE TABLE IF NOT EXISTS public.services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id uuid NOT NULL REFERENCES public.sellers(id) ON DELETE CASCADE,
  title text NOT NULL,
  category text NOT NULL DEFAULT 'Outro',
  description text NOT NULL DEFAULT '',
  price_from numeric(14,2),
  pricing_details text NOT NULL DEFAULT '',
  municipality text NOT NULL DEFAULT '',
  contact_phone text NOT NULL DEFAULT '',
  travel_mode text NOT NULL DEFAULT 'ambos'
    CHECK (travel_mode IN ('desloca', 'recebe_clientes', 'ambos')),
  portfolio_urls text[] NOT NULL DEFAULT '{}'::text[],
  status text NOT NULL DEFAULT 'aprovado'
    CHECK (status IN ('pendente', 'aprovado', 'rejeitado')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS services_status_created_idx
  ON public.services (status, created_at DESC);
CREATE INDEX IF NOT EXISTS services_seller_idx
  ON public.services (seller_id);

GRANT SELECT ON public.services TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.services TO authenticated;
GRANT ALL ON public.services TO service_role;

ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Servicos aprovados publicos" ON public.services;
CREATE POLICY "Servicos aprovados publicos" ON public.services
  FOR SELECT TO anon USING (status = 'aprovado');
DROP POLICY IF EXISTS "Servicos visiveis autenticado" ON public.services;
CREATE POLICY "Servicos visiveis autenticado" ON public.services
  FOR SELECT TO authenticated
  USING (
    status = 'aprovado'
    OR public.has_role(auth.uid(), 'admin')
    OR seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid())
  );
DROP POLICY IF EXISTS "Prestador publica servico proprio" ON public.services;
CREATE POLICY "Prestador publica servico proprio" ON public.services
  FOR INSERT TO authenticated
  WITH CHECK (
    status = 'aprovado'
    AND seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid())
  );
DROP POLICY IF EXISTS "Prestador atualiza servico proprio" ON public.services;
CREATE POLICY "Prestador atualiza servico proprio" ON public.services
  FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid())
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid())
  );
DROP POLICY IF EXISTS "Prestador apaga servico proprio" ON public.services;
CREATE POLICY "Prestador apaga servico proprio" ON public.services
  FOR DELETE TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid())
  );

COMMENT ON TABLE public.services IS 'Public listings for independent service providers in Bazar do Bié.';
COMMENT ON COLUMN public.services.travel_mode IS 'Whether the provider travels to customers, receives customers, or does both.';
COMMENT ON COLUMN public.services.portfolio_urls IS 'Public links to examples of the provider work.';
