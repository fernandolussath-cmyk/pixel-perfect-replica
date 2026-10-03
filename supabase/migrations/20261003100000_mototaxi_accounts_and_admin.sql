BEGIN;

CREATE TABLE IF NOT EXISTS public.mototaxi_passengers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  phone text NOT NULL,
  bi_number text NOT NULL,
  photo_path text,
  bi_status text NOT NULL DEFAULT 'pendente'
    CHECK (bi_status IN ('pendente','verificado','rejeitado')),
  terms_accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.mototaxi_drivers
  ADD COLUMN IF NOT EXISTS bi_number text,
  ADD COLUMN IF NOT EXISTS photo_path text,
  ADD COLUMN IF NOT EXISTS bi_status text NOT NULL DEFAULT 'pendente',
  ADD COLUMN IF NOT EXISTS test_drive_status text NOT NULL DEFAULT 'pendente',
  ADD COLUMN IF NOT EXISTS test_drive_notes text,
  ADD COLUMN IF NOT EXISTS documents_status text NOT NULL DEFAULT 'pendente';

ALTER TABLE public.mototaxi_drivers
  DROP CONSTRAINT IF EXISTS mototaxi_drivers_bi_status_check;
ALTER TABLE public.mototaxi_drivers
  ADD CONSTRAINT mototaxi_drivers_bi_status_check
  CHECK (bi_status IN ('pendente','verificado','rejeitado'));

ALTER TABLE public.mototaxi_drivers
  DROP CONSTRAINT IF EXISTS mototaxi_drivers_test_drive_status_check;
ALTER TABLE public.mototaxi_drivers
  ADD CONSTRAINT mototaxi_drivers_test_drive_status_check
  CHECK (test_drive_status IN ('pendente','apto','nao_apto'));

ALTER TABLE public.mototaxi_drivers
  DROP CONSTRAINT IF EXISTS mototaxi_drivers_documents_status_check;
ALTER TABLE public.mototaxi_drivers
  ADD CONSTRAINT mototaxi_drivers_documents_status_check
  CHECK (documents_status IN ('pendente','verificado','rejeitado'));

CREATE INDEX IF NOT EXISTS mototaxi_passengers_bi_idx ON public.mototaxi_passengers(bi_number);
CREATE INDEX IF NOT EXISTS mototaxi_passengers_status_idx ON public.mototaxi_passengers(bi_status);
CREATE INDEX IF NOT EXISTS mototaxi_drivers_approval_idx ON public.mototaxi_drivers(approval_status);

ALTER TABLE public.mototaxi_passengers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.mototaxi_passengers FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.mototaxi_passengers TO authenticated;

DROP POLICY IF EXISTS "passenger own profile" ON public.mototaxi_passengers;
CREATE POLICY "passenger own profile"
ON public.mototaxi_passengers
FOR ALL TO authenticated
USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))
WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "driver own profile" ON public.mototaxi_drivers;
CREATE POLICY "driver own profile"
ON public.mototaxi_drivers
FOR ALL TO authenticated
USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))
WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

INSERT INTO storage.buckets (id, name, public)
VALUES ('mototaxi-profile-photos', 'mototaxi-profile-photos', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "mototaxi users upload own profile photo" ON storage.objects;
CREATE POLICY "mototaxi users upload own profile photo"
ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'mototaxi-profile-photos'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "mototaxi users update own profile photo" ON storage.objects;
CREATE POLICY "mototaxi users update own profile photo"
ON storage.objects
FOR UPDATE TO authenticated
USING (
  bucket_id = 'mototaxi-profile-photos'
  AND (storage.foldername(name))[1] = auth.uid()::text
)
WITH CHECK (
  bucket_id = 'mototaxi-profile-photos'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "mototaxi users delete own profile photo" ON storage.objects;
CREATE POLICY "mototaxi users delete own profile photo"
ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'mototaxi-profile-photos'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "mototaxi users read own profile photo" ON storage.objects;
CREATE POLICY "mototaxi users read own profile photo"
ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'mototaxi-profile-photos'
  AND (
    (storage.foldername(name))[1] = auth.uid()::text
    OR public.has_role(auth.uid(), 'admin')
  )
);

CREATE OR REPLACE FUNCTION public.update_mototaxi_profile_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS mototaxi_passengers_updated_at ON public.mototaxi_passengers;
CREATE TRIGGER mototaxi_passengers_updated_at
BEFORE UPDATE ON public.mototaxi_passengers
FOR EACH ROW EXECUTE FUNCTION public.update_mototaxi_profile_updated_at();

NOTIFY pgrst, 'reload schema';
COMMIT;