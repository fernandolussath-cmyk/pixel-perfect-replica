-- Per-service geographic coverage for Bazar do Bié Serviços.
BEGIN;

CREATE TABLE IF NOT EXISTS public.company_service_coverage (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES public.company_services(id) ON DELETE CASCADE,
  province text NOT NULL,
  municipality text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_service_coverage_province_nonempty CHECK (char_length(trim(province)) BETWEEN 2 AND 100),
  CONSTRAINT company_service_coverage_municipality_nonempty CHECK (municipality IS NULL OR char_length(trim(municipality)) BETWEEN 2 AND 100)
);

CREATE UNIQUE INDEX IF NOT EXISTS company_service_coverage_unique_area_idx
  ON public.company_service_coverage(service_id, province, COALESCE(municipality, ''));
CREATE INDEX IF NOT EXISTS company_service_coverage_service_idx
  ON public.company_service_coverage(service_id);

CREATE OR REPLACE FUNCTION public.validate_company_service_coverage()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.municipalities m
    WHERE m.country = 'Angola' AND m.active = true
      AND m.province = NEW.province
      AND (NEW.municipality IS NULL OR m.name = NEW.municipality)
  ) THEN
    RAISE EXCEPTION 'Província ou município inválido: % / %', NEW.province, COALESCE(NEW.municipality, 'Toda a província');
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS validate_company_service_coverage_before_write ON public.company_service_coverage;
CREATE TRIGGER validate_company_service_coverage_before_write
BEFORE INSERT OR UPDATE ON public.company_service_coverage
FOR EACH ROW EXECUTE FUNCTION public.validate_company_service_coverage();

ALTER TABLE public.company_service_coverage ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public reads company service coverage" ON public.company_service_coverage;
CREATE POLICY "Public reads company service coverage"
  ON public.company_service_coverage FOR SELECT TO anon, authenticated USING (true);

REVOKE ALL ON public.company_service_coverage FROM anon, authenticated;
GRANT SELECT ON public.company_service_coverage TO anon, authenticated;
GRANT ALL ON public.company_service_coverage TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
