-- Administratively configurable province availability for registration/location selectors.
BEGIN;
CREATE TABLE IF NOT EXISTS public.province_availability (
  province text PRIMARY KEY,
  enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
INSERT INTO public.province_availability(province, enabled)
SELECT DISTINCT province, true
FROM public.municipalities
WHERE country='Angola' AND active=true
ON CONFLICT(province) DO NOTHING;

ALTER TABLE public.province_availability ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Province availability readable by everyone" ON public.province_availability;
CREATE POLICY "Province availability readable by everyone"
  ON public.province_availability FOR SELECT USING (true);
DROP POLICY IF EXISTS "Admins manage province availability" ON public.province_availability;
CREATE POLICY "Admins manage province availability"
  ON public.province_availability FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role='admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id=auth.uid() AND r.role='admin'));

GRANT SELECT ON public.province_availability TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.province_availability TO authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
