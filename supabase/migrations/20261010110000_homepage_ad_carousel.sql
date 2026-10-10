-- Editable homepage advertising carousel for the "Bié, Angola" image panel.
BEGIN;

CREATE TABLE IF NOT EXISTS public.homepage_ads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  storage_path text NOT NULL UNIQUE,
  position integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS homepage_ads_active_position_idx
  ON public.homepage_ads(active, position, created_at);

ALTER TABLE public.homepage_ads ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.homepage_ads TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.homepage_ads TO authenticated;

DROP POLICY IF EXISTS "Public reads active homepage ads" ON public.homepage_ads;
CREATE POLICY "Public reads active homepage ads"
  ON public.homepage_ads FOR SELECT TO anon, authenticated
  USING (active OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Admins manage homepage ads" ON public.homepage_ads;
CREATE POLICY "Admins manage homepage ads"
  ON public.homepage_ads FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'homepage-ads',
  'homepage-ads',
  true,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Public reads homepage ad images" ON storage.objects;
CREATE POLICY "Public reads homepage ad images"
  ON storage.objects FOR SELECT TO anon, authenticated
  USING (bucket_id = 'homepage-ads');

DROP POLICY IF EXISTS "Admins manage homepage ad images" ON storage.objects;
CREATE POLICY "Admins manage homepage ad images"
  ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'homepage-ads' AND public.has_role(auth.uid(), 'admin'))
  WITH CHECK (bucket_id = 'homepage-ads' AND public.has_role(auth.uid(), 'admin'));

NOTIFY pgrst, 'reload schema';
COMMIT;
