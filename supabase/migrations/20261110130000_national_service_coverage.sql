BEGIN;

-- Geographic coverage for all marketplace service verticals.
ALTER TABLE public.mototaxi_drivers ADD COLUMN IF NOT EXISTS province text;
ALTER TABLE public.mototaxi_passengers ADD COLUMN IF NOT EXISTS province text;
ALTER TABLE public.mototaxi_passengers ADD COLUMN IF NOT EXISTS municipality text;
ALTER TABLE public.food_restaurants ADD COLUMN IF NOT EXISTS province text;
ALTER TABLE public.services ADD COLUMN IF NOT EXISTS province text;
ALTER TABLE public.express_drivers ADD COLUMN IF NOT EXISTS province text;

UPDATE public.mototaxi_drivers d
SET province = m.province
FROM public.municipalities m
WHERE d.province IS NULL AND d.municipality = m.name AND m.country = 'Angola' AND m.active = true AND m.province = 'Bié';


UPDATE public.express_drivers d
SET province = COALESCE(m.province, 'Bié')
FROM public.municipalities m
WHERE d.province IS NULL AND d.municipality = m.name
  AND m.country = 'Angola' AND m.active = true AND m.province = 'Bié';

UPDATE public.food_restaurants r
SET province = m.province
FROM public.municipalities m
WHERE r.province IS NULL AND r.municipality = m.name AND m.country = 'Angola' AND m.active = true AND m.province = 'Bié';

UPDATE public.services s
SET province = COALESCE(sel.province, m.province, 'Bié')
FROM public.sellers sel
LEFT JOIN public.municipalities m
  ON m.name = s.municipality AND m.province = 'Bié' AND m.country = 'Angola' AND m.active = true
WHERE s.province IS NULL AND sel.id = s.seller_id;

-- Keep existing product listings geographically explicit at national level.
UPDATE public.products p
SET location = concat_ws(', ', nullif(trim(p.location), ''), s.province)
FROM public.sellers s
WHERE p.seller_id = s.id
  AND s.province IS NOT NULL
  AND trim(s.province) <> ''
  AND coalesce(p.location, '') NOT ILIKE '%' || s.province || '%';

UPDATE public.mototaxi_passengers p
SET province = COALESCE(pr.province, m.province, 'Bié'),
    municipality = COALESCE(NULLIF(pr.municipality, ''), p.municipality)
FROM public.profiles pr
LEFT JOIN public.municipalities m
  ON m.name = pr.municipality AND m.province = 'Bié' AND m.country = 'Angola' AND m.active = true
WHERE pr.id = p.user_id
  AND (p.province IS NULL OR p.municipality IS NULL OR p.municipality = '');

-- The Express service can receive requests from/to every municipality.
-- New zones are created with zero municipality surcharge; the configured
-- base/additional fees remain in force and operations must confirm the final quote.
ALTER TABLE public.express_zones ADD COLUMN IF NOT EXISTS province text;
ALTER TABLE public.express_zones ADD COLUMN IF NOT EXISTS municipality text;

UPDATE public.express_zones z
SET province = m.province, municipality = m.name
FROM public.municipalities m
WHERE m.country = 'Angola' AND m.active = true
  AND (z.name = m.name OR z.name = m.name || ' · ' || m.province)
  AND (z.province IS NULL OR z.municipality IS NULL);

INSERT INTO public.express_zones (name, description, delivery_fee, active, province, municipality)
SELECT m.name || ' · ' || m.province,
       'Zona nacional de entrega — ' || m.name || ', ' || m.province,
       0, true, m.province, m.name
FROM public.municipalities m
WHERE m.country = 'Angola' AND m.active = true
  AND NOT EXISTS (
    SELECT 1 FROM public.express_zones z
    WHERE z.province = m.province AND z.municipality = m.name
  );

CREATE INDEX IF NOT EXISTS express_zones_province_municipality_idx
ON public.express_zones (province, municipality) WHERE active = true;

ALTER TABLE public.express_deliveries ADD COLUMN IF NOT EXISTS pickup_province text;
ALTER TABLE public.express_deliveries ADD COLUMN IF NOT EXISTS pickup_municipality text;
ALTER TABLE public.express_deliveries ADD COLUMN IF NOT EXISTS delivery_province text;
ALTER TABLE public.express_deliveries ADD COLUMN IF NOT EXISTS delivery_municipality text;

CREATE OR REPLACE FUNCTION public.set_express_delivery_geography()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.origin_zone_id IS NOT NULL THEN
    SELECT z.province, z.municipality
      INTO NEW.pickup_province, NEW.pickup_municipality
      FROM public.express_zones z WHERE z.id = NEW.origin_zone_id;
  END IF;
  IF NEW.destination_zone_id IS NOT NULL THEN
    SELECT z.province, z.municipality
      INTO NEW.delivery_province, NEW.delivery_municipality
      FROM public.express_zones z WHERE z.id = NEW.destination_zone_id;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_express_delivery_geography ON public.express_deliveries;
CREATE TRIGGER set_express_delivery_geography
BEFORE INSERT OR UPDATE OF origin_zone_id, destination_zone_id
ON public.express_deliveries
FOR EACH ROW EXECUTE FUNCTION public.set_express_delivery_geography();

-- Province-aware restaurant save RPC. Keep the old signature for older clients.
CREATE OR REPLACE FUNCTION public.save_food_restaurant(
  _name text, _description text, _phone text, _address text, _municipality text,
  _website text, _logo_path text, _is_open boolean, _payment_methods text[],
  _payment_instructions text, _province text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  rid uuid;
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Inicia sessão.'; END IF;
  IF length(trim(_name)) < 2 OR length(trim(_phone)) < 6 OR length(trim(_address)) < 3 THEN
    RAISE EXCEPTION 'Preenche nome, telefone e morada.';
  END IF;
  IF length(_name) > 120 OR length(_description) > 1000 OR length(_phone) > 40
     OR length(_address) > 240 OR length(coalesce(_municipality,'')) > 80
     OR length(coalesce(_province,'')) > 80 OR length(coalesce(_website,'')) > 240 THEN
    RAISE EXCEPTION 'Campo demasiado longo.';
  END IF;
  IF _logo_path IS NOT NULL AND _logo_path NOT LIKE uid::text || '/%' THEN
    RAISE EXCEPTION 'Logótipo inválido.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.municipalities m
    WHERE m.country = 'Angola' AND m.active = true
      AND m.province = trim(_province) AND m.name = trim(_municipality)
  ) THEN
    RAISE EXCEPTION 'Seleciona uma província e município válidos.';
  END IF;

  INSERT INTO public.food_restaurants(
    owner_id,name,description,phone,address,province,municipality,website,logo_path,is_open,status,
    payment_methods,payment_instructions
  )
  VALUES(
    uid,trim(_name),coalesce(_description,''),trim(_phone),trim(_address),trim(_province),
    trim(_municipality),nullif(trim(_website),''),_logo_path,_is_open,'pendente',
    coalesce(_payment_methods,ARRAY['Dinheiro']::text[]),coalesce(_payment_instructions,'')
  )
  ON CONFLICT(owner_id) DO UPDATE SET
    name=excluded.name,description=excluded.description,phone=excluded.phone,address=excluded.address,
    province=excluded.province,municipality=excluded.municipality,website=excluded.website,
    logo_path=coalesce(excluded.logo_path,public.food_restaurants.logo_path),is_open=excluded.is_open,
    payment_methods=excluded.payment_methods,payment_instructions=excluded.payment_instructions,
    updated_at=now()
  RETURNING id INTO rid;
  RETURN rid;
END;
$$;

REVOKE ALL ON FUNCTION public.save_food_restaurant(text,text,text,text,text,text,text,boolean,text[],text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_food_restaurant(text,text,text,text,text,text,text,boolean,text[],text,text) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
