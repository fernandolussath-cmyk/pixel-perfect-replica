-- Repair the public company-services catalogue and keep advertised prices as starting prices.
BEGIN;

ALTER TABLE IF EXISTS public.company_services
  ADD COLUMN IF NOT EXISTS pricing_options jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS price_display_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS custom_quote_required boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS modalities jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

DO $$
BEGIN
  IF to_regclass('public.company_services') IS NULL THEN
    RAISE EXCEPTION 'A tabela public.company_services não existe. A migração principal Bazar do Bié Serviços tem de ser aplicada primeiro.';
  END IF;
  IF to_regclass('public.service_categories') IS NULL THEN
    RAISE EXCEPTION 'A tabela public.service_categories não existe. A migração principal Bazar do Bié Serviços tem de ser aplicada primeiro.';
  END IF;
END $$;

CREATE OR REPLACE VIEW public.company_services_catalog
WITH (security_barrier = true)
AS
SELECT
  s.id, s.category_id, c.name AS category_name, s.title, s.description, s.image_url,
  s.modalities,
  CASE WHEN s.price_display_enabled THEN
    COALESCE((SELECT jsonb_agg(
      CASE WHEN jsonb_typeof(p.value) = 'object' THEN
        jsonb_set(p.value, '{billing_unit}', to_jsonb(COALESCE(p.value->>'billing_unit','a_partir')), true)
      ELSE p.value END
      ORDER BY p.ordinality)
      FROM jsonb_array_elements(s.pricing_options) WITH ORDINALITY AS p(value, ordinality)), '[]'::jsonb)
  ELSE COALESCE((
    SELECT jsonb_agg(jsonb_set(p.value, '{amount}', 'null'::jsonb, true) ORDER BY p.ordinality)
    FROM jsonb_array_elements(s.pricing_options) WITH ORDINALITY AS p(value, ordinality)
  ), '[]'::jsonb) END AS pricing_options,
  s.price_display_enabled, s.custom_quote_required, s.active, s.sort_order
FROM public.company_services s
LEFT JOIN public.service_categories c ON c.id = s.category_id
WHERE s.active = true AND (c.id IS NULL OR c.active = true);

REVOKE ALL ON public.company_services_catalog FROM anon, authenticated;
GRANT SELECT ON public.company_services_catalog TO anon, authenticated;
NOTIFY pgrst, 'reload schema';
COMMIT;
