-- Persist province alongside municipality for seller profiles.
-- Additive only: existing rows are retained and backfilled where a municipality match exists.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS province text;
ALTER TABLE public.sellers ADD COLUMN IF NOT EXISTS province text;

UPDATE public.profiles p
SET province = m.province
FROM public.municipalities m
WHERE p.province IS NULL
  AND p.municipality = m.name
  AND m.country = 'Angola'
  AND m.active = true;

UPDATE public.sellers s
SET province = m.province
FROM public.municipalities m
WHERE s.province IS NULL
  AND s.municipality = m.name
  AND m.country = 'Angola'
  AND m.active = true;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name text := COALESCE(NEW.raw_user_meta_data->>'full_name', '');
  v_phone text := COALESCE(NEW.raw_user_meta_data->>'phone', '');
  v_province text := COALESCE(NEW.raw_user_meta_data->>'province', '');
  v_municipality text := COALESCE(NEW.raw_user_meta_data->>'municipality', '');
  v_address text := COALESCE(NEW.raw_user_meta_data->>'address', '');
  v_store text := NULLIF(COALESCE(NEW.raw_user_meta_data->>'store_name', ''), '');
BEGIN
  INSERT INTO public.profiles (id, full_name, phone, province, municipality, address)
  VALUES (NEW.id, v_full_name, v_phone, v_province, v_municipality, v_address)
  ON CONFLICT (id) DO NOTHING;

  IF lower(NEW.email) = 'fernandolussath@gmail.com' THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin')
    ON CONFLICT DO NOTHING;
  ELSE
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'seller')
    ON CONFLICT DO NOTHING;

    INSERT INTO public.sellers (user_id, full_name, store_name, phone, province, municipality, address)
    VALUES (NEW.id, v_full_name, v_store, v_phone, v_province, v_municipality, v_address)
    ON CONFLICT (user_id) DO NOTHING;

    INSERT INTO public.notifications (type, message, metadata)
    VALUES ('novo_vendedor', 'Novo vendedor registado: ' || COALESCE(NULLIF(v_full_name,''), NEW.email),
            jsonb_build_object('user_id', NEW.id, 'email', NEW.email));
  END IF;

  RETURN NEW;
END;
$$;
