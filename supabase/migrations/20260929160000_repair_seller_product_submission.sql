-- Repair seller product submission and payment settings.
-- Safe to run repeatedly in Supabase SQL Editor or through migrations.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS delivery_location text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_email text NOT NULL DEFAULT '';

ALTER TABLE public.sellers
  ADD COLUMN IF NOT EXISTS payment_methods text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS payment_details jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Authenticated sellers may create only pending products belonging to themselves.
-- Approval status and privileged fields remain controlled by the platform/admin.
DROP POLICY IF EXISTS "Seller creates own pending products" ON public.products;
CREATE POLICY "Seller creates own pending products"
  ON public.products
  FOR INSERT
  TO authenticated
  WITH CHECK (
    seller_id IN (
      SELECT s.id
      FROM public.sellers AS s
      WHERE s.user_id = auth.uid()
        AND s.can_publish = true
    )
    AND status = 'pendente'
    AND sold_count = 0
    AND is_demo = false
  );

-- Ensure product uploads are stored in the expected bucket.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Seller uploads own product images" ON storage.objects;
CREATE POLICY "Seller uploads own product images"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'product-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Seller updates own product images" ON storage.objects;
CREATE POLICY "Seller updates own product images"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'product-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'product-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "Seller deletes own product images" ON storage.objects;
CREATE POLICY "Seller deletes own product images"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'product-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

NOTIFY pgrst, 'reload schema';
