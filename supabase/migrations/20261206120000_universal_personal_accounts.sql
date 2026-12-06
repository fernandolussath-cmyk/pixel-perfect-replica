-- Universal personal accounts.
-- Existing seller, passenger, driver and affiliate rows are intentionally preserved.
-- New auth users receive only a personal profile; service profiles are activated separately.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_full_name text := COALESCE(NEW.raw_user_meta_data->>'full_name', '');
  v_phone text := COALESCE(NEW.raw_user_meta_data->>'phone', '');
  v_municipality text := COALESCE(NEW.raw_user_meta_data->>'municipality', '');
  v_address text := COALESCE(NEW.raw_user_meta_data->>'address', '');
BEGIN
  INSERT INTO public.profiles (id, full_name, phone, municipality, address)
  VALUES (NEW.id, v_full_name, v_phone, v_municipality, v_address)
  ON CONFLICT (id) DO UPDATE SET
    full_name = CASE WHEN public.profiles.full_name = '' THEN EXCLUDED.full_name ELSE public.profiles.full_name END,
    phone = CASE WHEN public.profiles.phone = '' THEN EXCLUDED.phone ELSE public.profiles.phone END,
    municipality = CASE WHEN public.profiles.municipality = '' THEN EXCLUDED.municipality ELSE public.profiles.municipality END,
    address = CASE WHEN public.profiles.address = '' THEN EXCLUDED.address ELSE public.profiles.address END;

  IF lower(COALESCE(NEW.email, '')) = 'fernandolussath@gmail.com' THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'admin')
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.handle_new_user() IS
  'bazar-universal-personal-account-v1: creates a personal profile only; service profiles are activated independently.';
