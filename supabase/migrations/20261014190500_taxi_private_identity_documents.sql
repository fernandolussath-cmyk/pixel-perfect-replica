-- Documentos de identificação dos taxistas: privados, nunca no bucket público.
BEGIN;
ALTER TABLE public.mototaxi_drivers
  ADD COLUMN IF NOT EXISTS license_photo_path text,
  ADD COLUMN IF NOT EXISTS bi_front_photo_path text,
  ADD COLUMN IF NOT EXISTS bi_back_photo_path text;
INSERT INTO storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
VALUES ('taxi-private-documents','taxi-private-documents',false,5242880,ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO UPDATE SET public=false, file_size_limit=5242880,allowed_mime_types=ARRAY['image/jpeg','image/png','image/webp'];
DROP POLICY IF EXISTS "taxi_driver_upload_own_documents" ON storage.objects;
CREATE POLICY "taxi_driver_upload_own_documents" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id='taxi-private-documents' AND (storage.foldername(name))[1]=(SELECT auth.uid()::text));
DROP POLICY IF EXISTS "taxi_driver_read_own_documents" ON storage.objects;
CREATE POLICY "taxi_driver_read_own_documents" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id='taxi-private-documents' AND (storage.foldername(name))[1]=(SELECT auth.uid()::text));
-- Administradores consultam através de URLs assinadas produzidas no servidor após validação da função admin.
COMMIT;