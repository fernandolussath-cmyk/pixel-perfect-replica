-- Repair the services table used by the seller service-submission form.
-- Does not modify products, sellers, or existing service records.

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

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS is_available boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS availability_note text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS working_days text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS working_hours text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS service_area text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_email text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS rejection_reason text;

CREATE INDEX IF NOT EXISTS services_status_created_idx
  ON public.services (status, created_at DESC);
CREATE INDEX IF NOT EXISTS services_seller_idx
  ON public.services (seller_id);

GRANT SELECT ON public.services TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.services TO authenticated;
GRANT ALL ON public.services TO service_role;

ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Vendedor cria serviço pendente" ON public.services;
CREATE POLICY "Vendedor cria serviço pendente"
  ON public.services FOR INSERT TO authenticated
  WITH CHECK (
    status = 'pendente'
    AND seller_id IN (
      SELECT s.id FROM public.sellers s
      WHERE s.user_id = auth.uid() AND s.can_publish = true
    )
  );

DROP POLICY IF EXISTS "Serviços visíveis ao autenticado" ON public.services;
CREATE POLICY "Serviços visíveis ao autenticado"
  ON public.services FOR SELECT TO authenticated
  USING (
    status = 'aprovado'
    OR public.has_role(auth.uid(), 'admin')
    OR seller_id IN (SELECT s.id FROM public.sellers s WHERE s.user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Serviços aprovados públicos" ON public.services;
CREATE POLICY "Serviços aprovados públicos"
  ON public.services FOR SELECT TO anon
  USING (status = 'aprovado');

DROP POLICY IF EXISTS "Admin gere serviços" ON public.services;
CREATE POLICY "Admin gere serviços"
  ON public.services FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

NOTIFY pgrst, 'reload schema';
