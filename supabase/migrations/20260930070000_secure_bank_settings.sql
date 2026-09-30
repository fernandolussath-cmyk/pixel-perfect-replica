-- Security hardening for Bazar do Bié.
-- Bank account settings must not be readable or writable by arbitrary signed-in users.
-- Admin-only access; existing policies are removed so permissive policies cannot OR
-- with this policy. This migration is safe to re-run.

ALTER TABLE public.bank_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.bank_settings FROM anon;
REVOKE ALL PRIVILEGES ON TABLE public.bank_settings FROM authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bank_settings TO authenticated;
GRANT ALL PRIVILEGES ON TABLE public.bank_settings TO service_role;

DO $$
DECLARE
  policy_row record;
BEGIN
  FOR policy_row IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'bank_settings'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.bank_settings', policy_row.policyname);
  END LOOP;

  EXECUTE $policy$
    CREATE POLICY "Only admins manage bank settings"
      ON public.bank_settings
      FOR ALL
      TO authenticated
      USING (public.has_role(auth.uid(), 'admin'))
      WITH CHECK (public.has_role(auth.uid(), 'admin'))
  $policy$;
END
$$;

-- Product images are intentionally public marketplace content. Upload, update, and
-- deletion remain restricted by the existing owner-folder policies. Do not make
-- this bucket private without also changing the app to use signed image URLs.
NOTIFY pgrst, 'reload schema';
