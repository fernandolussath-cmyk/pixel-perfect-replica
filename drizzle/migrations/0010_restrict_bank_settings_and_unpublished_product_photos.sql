ALTER POLICY "Vendedor autenticado ve dados bancarios"
ON public.bank_settings
TO authenticated
USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));

ALTER POLICY "Fotos de produtos legiveis"
ON storage.objects
TO anon, authenticated
USING (
  bucket_id = 'product-images'
  AND (
    (storage.foldername(name))[1] = (select auth.uid()::text)
    OR (select public.has_role((select auth.uid()), 'admin'::public.app_role))
    OR EXISTS (
      SELECT 1
      FROM public.product_images AS image
      JOIN public.products AS product ON product.id = image.product_id
      WHERE product.status IN ('aprovado', 'vendido')
        AND image.url IN (storage.objects.name, 'product-images/' || storage.objects.name)
    )
  )
);