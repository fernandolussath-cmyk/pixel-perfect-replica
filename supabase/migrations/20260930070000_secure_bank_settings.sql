-- Security hardening for Bazar do Bié.
-- Bank account settings must not be readable or writable by arbitrary signed-in users.
-- The policy is admin-only; this migration is idempotent.

ALTER TABLE public.bank_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.bank_settings FROM anon;
REVOKE ALL PRIVILEGES ON TABLE public.bank_settings FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bank_settings TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.bank_settings TO service_role;

DO $$
DECLARE
  policy_row record;
BEGIN
  IF to_regclass('public.bank_settings') IS NULL THEN
    RAISE NOTICE 'public.bank_settings does not exist; skipping policy creation.';
    RETURN;
  END IF;

  FOR policy_row IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'bank_settings'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.bank_settings', policy_row.policyname);
  END LOOP;

  CREATE POLICY "Only admins manage bank settings"
    ON public.bank_settings
    FOR ALL
    TO authenticated
    USING (public.has_role(auth.uid(), 'admin'))
    WITH CHECK (public.has_role(auth.uid(), 'admin'));
END
$$;

-- Product images are intentionally public marketplace content. Upload, update, and
-- deletion remain restricted by the existing owner-folder policies. Do not make
-- this bucket private without also changing the app to use signed image URLs.
NOTIFY pgrst, 'reload schema';
