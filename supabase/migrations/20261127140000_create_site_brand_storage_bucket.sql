-- Create the public storage bucket required by the administrator logo-upload feature.
-- Uploads are performed server-side with the service role; public access is read-only.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'site-brand',
  'site-brand',
  true,
  2097152,
  ARRAY['image/png', 'image/jpeg', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public can read platform logo assets" ON storage.objects;
CREATE POLICY "Public can read platform logo assets"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'site-brand');
