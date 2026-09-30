-- Expand service listings with availability and a review workflow.
ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS is_available boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS availability_note text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS working_days text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS working_hours text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS service_area text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_email text NOT NULL DEFAULT '';

ALTER TABLE public.services ALTER COLUMN status SET DEFAULT 'pendente';

DROP POLICY IF EXISTS "Prestador publica servico proprio" ON public.services;
CREATE POLICY "Prestador publica servico proprio" ON public.services
  FOR INSERT TO authenticated
  WITH CHECK (
    status = 'pendente'
    AND seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid())
  );

DROP POLICY IF EXISTS "Prestador atualiza servico proprio" ON public.services;
CREATE POLICY "Prestador atualiza servico proprio" ON public.services
  FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR (
      status = 'pendente'
      AND seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid())
    )
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR (
      status = 'pendente'
      AND seller_id IN (SELECT id FROM public.sellers WHERE user_id = auth.uid())
    )
  );

COMMENT ON COLUMN public.services.is_available IS 'Whether the provider currently accepts new service requests.';
COMMENT ON COLUMN public.services.availability_note IS 'Additional availability information, booking lead time, or exceptions.';
COMMENT ON COLUMN public.services.working_days IS 'Days of the week when the provider normally works.';
COMMENT ON COLUMN public.services.working_hours IS 'Normal service hours, as entered by the provider.';
COMMENT ON COLUMN public.services.service_area IS 'Neighborhoods or municipalities covered by the provider.';
COMMENT ON COLUMN public.services.contact_email IS 'Optional public contact email for the service provider.';
