-- Bazar Seguro: make QR token lookup strictly read-only.
-- The HMAC key is created during migration / issuance, never during card listing.
INSERT INTO public.safety_card_keys(id)
VALUES (true)
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.safety_card_token(_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path=public,extensions,pg_temp
AS $$
  SELECT encode(
    extensions.hmac(convert_to(_id::text, 'UTF8'), k.secret, 'sha256'),
    'hex'
  )
  FROM public.safety_card_keys AS k
  WHERE k.id = true
$$;

REVOKE ALL ON FUNCTION public.safety_card_token(uuid) FROM PUBLIC, anon, authenticated;

-- The admin listing itself stays VOLATILE because the admin RPC returns
-- current QR tokens, but token lookup no longer attempts any INSERT.
ALTER FUNCTION public.admin_safety_cards() VOLATILE;
NOTIFY pgrst, 'reload schema';
