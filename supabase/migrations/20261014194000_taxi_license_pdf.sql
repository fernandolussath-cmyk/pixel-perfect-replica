-- Permitir carta de condução em PDF no bucket privado de documentos.
UPDATE storage.buckets SET allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','application/pdf'] WHERE id = 'taxi-private-documents';
