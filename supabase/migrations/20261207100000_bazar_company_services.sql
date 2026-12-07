-- Bazar do Bié Serviços: company-operated service catalogue and requests.
-- Legacy public.services marketplace is intentionally preserved.
CREATE TABLE IF NOT EXISTS public.service_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  image_url text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.company_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES public.service_categories(id) ON DELETE SET NULL,
  title text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  image_url text NOT NULL DEFAULT '',
  modalities jsonb NOT NULL DEFAULT '[]'::jsonb,
  pricing_options jsonb NOT NULL DEFAULT '[]'::jsonb,
  price_display_enabled boolean NOT NULL DEFAULT true,
  custom_quote_required boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.company_service_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_code text NOT NULL UNIQUE,
  customer_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  customer_name text NOT NULL,
  customer_phone text NOT NULL,
  service_id uuid REFERENCES public.company_services(id) ON DELETE SET NULL,
  service_title_snapshot text NOT NULL,
  category_name_snapshot text NOT NULL DEFAULT '',
  modality_snapshot text NOT NULL DEFAULT '',
  pricing_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  vehicle_type text,
  vehicle_model text,
  wash_type text,
  location text NOT NULL,
  preferred_date date,
  preferred_time text,
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'novo_pedido'
    CHECK (status IN ('novo_pedido','em_analise','orcamento_enviado','aguardando_confirmacao','confirmado','em_execucao','concluido','cancelado')),
  admin_quote numeric(14,2),
  admin_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.company_service_request_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES public.company_service_requests(id) ON DELETE CASCADE,
  previous_status text,
  new_status text NOT NULL,
  note text NOT NULL DEFAULT '',
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS company_services_active_sort_idx ON public.company_services(active, sort_order);
CREATE INDEX IF NOT EXISTS company_service_requests_created_idx ON public.company_service_requests(created_at DESC);
CREATE INDEX IF NOT EXISTS company_service_requests_customer_idx ON public.company_service_requests(customer_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS company_service_events_request_idx ON public.company_service_request_events(request_id, created_at DESC);
ALTER TABLE public.service_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_service_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_service_request_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public active service categories" ON public.service_categories;
CREATE POLICY "Public active service categories" ON public.service_categories FOR SELECT TO anon, authenticated USING (active = true);
DROP POLICY IF EXISTS "Public active company services" ON public.company_services;
CREATE POLICY "Public active company services" ON public.company_services FOR SELECT TO anon, authenticated USING (active = true);
DROP POLICY IF EXISTS "Public submits company service requests" ON public.company_service_requests;
CREATE POLICY "Public submits company service requests" ON public.company_service_requests FOR INSERT TO anon, authenticated WITH CHECK (
  status = 'novo_pedido' AND customer_user_id IS NOT DISTINCT FROM auth.uid()
);
DROP POLICY IF EXISTS "Customers read own company service requests" ON public.company_service_requests;
CREATE POLICY "Customers read own company service requests" ON public.company_service_requests FOR SELECT TO authenticated USING (customer_user_id = auth.uid());
GRANT SELECT ON public.service_categories, public.company_services TO anon, authenticated;
GRANT INSERT ON public.company_service_requests TO anon, authenticated;
GRANT SELECT ON public.company_service_requests TO authenticated;
GRANT ALL ON public.service_categories, public.company_services, public.company_service_requests, public.company_service_request_events TO service_role;
INSERT INTO public.service_categories(name,slug,description,sort_order) VALUES
('Limpeza doméstica','limpeza-domestica','Limpeza e organização de residências.',1),
('Lavandaria e tratamento de roupas','lavandaria','Lavagem, secagem e tratamento de roupas.',2),
('Cozinha ao domicílio','cozinha-ao-domicilio','Preparação de refeições na residência do cliente.',3),
('Louças e organização de cozinhas','loucas-cozinha','Lavagem de louças e organização de cozinhas.',4),
('Jardinagem e quintais','jardinagem','Jardinagem e manutenção de quintais.',5),
('Limpeza comercial','limpeza-comercial','Limpeza de escritórios e estabelecimentos.',6),
('Limpeza profunda','limpeza-profunda','Limpeza profunda de residências.',7),
('Lavagem de viaturas ao domicílio','lavagem-viaturas','Lavagem de carros e motorizadas no local indicado.',8)
ON CONFLICT (slug) DO NOTHING;

-- Derive snapshots from the authoritative catalogue; never trust browser-supplied prices or titles.
CREATE OR REPLACE FUNCTION public.validate_company_service_request()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $
DECLARE
  service_row public.company_services%ROWTYPE;
  category_label text;
  matched_price jsonb;
BEGIN
  SELECT * INTO service_row FROM public.company_services WHERE id = NEW.service_id AND active = true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Este serviço já não está disponível.'; END IF;
  SELECT name INTO category_label FROM public.service_categories WHERE id = service_row.category_id;
  NEW.service_title_snapshot := service_row.title;
  NEW.category_name_snapshot := COALESCE(category_label, '');
  NEW.status := 'novo_pedido';
  NEW.admin_quote := NULL;
  NEW.admin_notes := '';
  IF jsonb_array_length(service_row.modalities) > 0 AND NEW.modality_snapshot IS NOT NULL AND NEW.modality_snapshot <> ''
     AND NOT (service_row.modalities @> jsonb_build_array(NEW.modality_snapshot)) THEN
    RAISE EXCEPTION 'Modalidade inválida para este serviço.';
  END IF;
  IF NEW.pricing_snapshot IS NOT NULL AND NEW.pricing_snapshot <> '{}'::jsonb THEN
    SELECT option_value INTO matched_price
    FROM jsonb_array_elements(service_row.pricing_options) AS option_value
    WHERE option_value->>'label' = NEW.pricing_snapshot->>'label'
      AND option_value->>'billing_unit' = NEW.pricing_snapshot->>'billing_unit'
    LIMIT 1;
    IF matched_price IS NULL THEN RAISE EXCEPTION 'Opção de preço inválida. Atualize a página e tente novamente.'; END IF;
    NEW.pricing_snapshot := matched_price;
  END IF;
  IF NEW.pricing_snapshot IS NULL THEN NEW.pricing_snapshot := '{}'::jsonb; END IF;
  IF NEW.customer_phone !~ '^[+0-9() .-]{6,40}
CREATE OR REPLACE FUNCTION public.log_company_service_request_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $
BEGIN
  INSERT INTO public.company_service_request_events(request_id, previous_status, new_status, note, changed_by)
  VALUES (NEW.id, NULL, NEW.status, 'Pedido recebido pelo Bazar do Bié Serviços.', NEW.customer_user_id);
  RETURN NEW;
END;
$;
DROP TRIGGER IF EXISTS company_service_request_created_event ON public.company_service_requests;
CREATE TRIGGER company_service_request_created_event
AFTER INSERT ON public.company_service_requests
FOR EACH ROW EXECUTE FUNCTION public.log_company_service_request_created();

-- Public catalogue view never exposes numeric prices when the administrator hides them.
CREATE OR REPLACE VIEW public.company_services_catalog AS
SELECT s.id, s.category_id, c.name AS category_name, s.title, s.description, s.image_url,
       s.modalities,
       CASE WHEN s.price_display_enabled THEN s.pricing_options
         ELSE COALESCE((
           SELECT jsonb_agg(jsonb_set(option_value, '{amount}', 'null'::jsonb, true))
           FROM jsonb_array_elements(s.pricing_options) AS option_value
         ), '[]'::jsonb)
       END AS pricing_options,
       s.price_display_enabled, s.custom_quote_required
FROM public.company_services s
LEFT JOIN public.service_categories c ON c.id = s.category_id
WHERE s.active = true AND (c.id IS NULL OR c.active = true);
REVOKE SELECT ON public.company_services FROM anon, authenticated;
GRANT SELECT ON public.company_services_catalog TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
 THEN RAISE EXCEPTION 'Contacto telefónico inválido.'; END IF;
  RETURN NEW;
END;
$;
DROP TRIGGER IF EXISTS validate_company_service_request_before_insert ON public.company_service_requests;
CREATE TRIGGER validate_company_service_request_before_insert
BEFORE INSERT ON public.company_service_requests
FOR EACH ROW EXECUTE FUNCTION public.validate_company_service_request();

-- Every new request starts with an immutable audit event.
CREATE OR REPLACE FUNCTION public.log_company_service_request_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $
BEGIN
  INSERT INTO public.company_service_request_events(request_id, previous_status, new_status, note, changed_by)
  VALUES (NEW.id, NULL, NEW.status, 'Pedido recebido pelo Bazar do Bié Serviços.', NEW.customer_user_id);
  RETURN NEW;
END;
$;
DROP TRIGGER IF EXISTS company_service_request_created_event ON public.company_service_requests;
CREATE TRIGGER company_service_request_created_event
AFTER INSERT ON public.company_service_requests
FOR EACH ROW EXECUTE FUNCTION public.log_company_service_request_created();

NOTIFY pgrst, 'reload schema';
