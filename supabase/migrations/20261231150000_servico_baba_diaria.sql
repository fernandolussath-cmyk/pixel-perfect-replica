-- Add the Bazar do Bié company-operated babysitting service.
-- Safe to run more than once: category and service slugs are unique.
INSERT INTO public.service_categories (name, slug, description, sort_order, active)
VALUES (
  'Cuidados infantis',
  'cuidados-infantis',
  'Acompanhamento e cuidados diários de bebés e crianças.',
  9,
  true
)
ON CONFLICT (slug) DO UPDATE
SET name = EXCLUDED.name,
    description = EXCLUDED.description,
    active = true;

INSERT INTO public.company_services (
  category_id,
  title,
  slug,
  description,
  image_url,
  modalities,
  pricing_options,
  price_display_enabled,
  custom_quote_required,
  active,
  sort_order
)
SELECT
  c.id,
  'Serviço de Babá',
  'servico-de-baba',
  'Cuidados e acompanhamento de bebés e crianças ao domicílio, com atenção à alimentação, higiene, segurança e rotina diária.',
  'https://content.app-sources.com/s/44567968568238561/uploads/Website_Images/Website_pics_Square_1-3476269.jpg?format=webp',
  '["Ao domicílio", "Diária"]'::jsonb,
  '[{"label":"Diária","billing_unit":"dia","amount":7900,"vehicle_type":null,"wash_type":null}]'::jsonb,
  true,
  false,
  true,
  9
FROM public.service_categories c
WHERE c.slug = 'cuidados-infantis'
ON CONFLICT (slug) DO UPDATE
SET category_id = EXCLUDED.category_id,
    title = EXCLUDED.title,
    description = EXCLUDED.description,
    image_url = EXCLUDED.image_url,
    modalities = EXCLUDED.modalities,
    pricing_options = EXCLUDED.pricing_options,
    price_display_enabled = true,
    custom_quote_required = false,
    active = true;
