BEGIN;

-- Fotos públicas do motoqueiro (para o passageiro identificar quem escolheu)
-- e foto da própria motorizada.
INSERT INTO storage.buckets (id, name, public)
VALUES ('mototaxi-public-photos', 'mototaxi-public-photos', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- Fotos de BI/perfil do passageiro permanecem privadas.
INSERT INTO storage.buckets (id, name, public)
VALUES ('mototaxi-profile-photos', 'mototaxi-profile-photos', false)
ON CONFLICT (id) DO UPDATE SET public = false;

ALTER TABLE public.mototaxi_drivers
  ADD COLUMN IF NOT EXISTS vehicle_photo_path text;

DROP POLICY IF EXISTS "mototaxi public photos upload own" ON storage.objects;
CREATE POLICY "mototaxi public photos upload own"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'mototaxi-public-photos'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "mototaxi public photos update own" ON storage.objects;
CREATE POLICY "mototaxi public photos update own"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id = 'mototaxi-public-photos'
  AND (storage.foldername(name))[1] = auth.uid()::text
)
WITH CHECK (
  bucket_id = 'mototaxi-public-photos'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "mototaxi public photos delete own" ON storage.objects;
CREATE POLICY "mototaxi public photos delete own"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'mototaxi-public-photos'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "mototaxi public photos read" ON storage.objects;
CREATE POLICY "mototaxi public photos read"
ON storage.objects FOR SELECT TO public
USING (bucket_id = 'mototaxi-public-photos');

-- Garantir que o bucket privado anterior também exista, pois os cadastros já o utilizam.
DROP POLICY IF EXISTS "mototaxi users upload own profile photo" ON storage.objects;
CREATE POLICY "mototaxi users upload own profile photo"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'mototaxi-profile-photos'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "mototaxi users update own profile photo" ON storage.objects;
CREATE POLICY "mototaxi users update own profile photo"
ON storage.objects FOR UPDATE TO authenticated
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
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id = 'mototaxi-profile-photos'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "mototaxi users read own profile photo" ON storage.objects;
CREATE POLICY "mototaxi users read own profile photo"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'mototaxi-profile-photos'
  AND (
    (storage.foldername(name))[1] = auth.uid()::text
    OR public.has_role(auth.uid(), 'admin')
  )
);

NOTIFY pgrst, 'reload schema';
COMMIT;