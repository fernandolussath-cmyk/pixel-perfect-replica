-- Mototáxi: comprovativos de pagamento de comissões e taxas por dia de conclusão.
ALTER TABLE public.mototaxi_ride_requests
  DROP CONSTRAINT IF EXISTS mototaxi_ride_requests_commission_status_check;
ALTER TABLE public.mototaxi_ride_requests
  ADD CONSTRAINT mototaxi_ride_requests_commission_status_check
  CHECK (commission_status IN ('pendente', 'em_analise', 'pago', 'isento'));

ALTER TABLE public.mototaxi_ride_requests
  ADD COLUMN IF NOT EXISTS commission_payment_date date,
  ADD COLUMN IF NOT EXISTS commission_payment_proof_path text,
  ADD COLUMN IF NOT EXISTS commission_payment_submitted_at timestamptz;

UPDATE public.mototaxi_ride_requests
SET commission_rate_pct = CASE
  WHEN EXTRACT(DOW FROM (completed_at AT TIME ZONE 'Africa/Luanda')) IN (0, 6) THEN 7.6
  ELSE 10
END,
commission_amount_kz = ROUND(COALESCE(fare_estimate_kz, 0) * CASE
  WHEN EXTRACT(DOW FROM (completed_at AT TIME ZONE 'Africa/Luanda')) IN (0, 6) THEN 7.6
  ELSE 10
END / 100)
WHERE status = 'concluida'
  AND completed_at IS NOT NULL
  AND COALESCE(commission_status, 'pendente') NOT IN ('pago', 'isento', 'em_analise');

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('mototaxi-commission-proofs', 'mototaxi-commission-proofs', false, 8388608, ARRAY['image/jpeg','image/png','image/webp','application/pdf'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 8388608, allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','application/pdf'];

DROP POLICY IF EXISTS "Motoqueiro envia o seu comprovativo de comissão" ON storage.objects;
CREATE POLICY "Motoqueiro envia o seu comprovativo de comissão"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'mototaxi-commission-proofs'
  AND (storage.foldername(name))[1] = auth.uid()::text
);
DROP POLICY IF EXISTS "Motoqueiro consulta os seus comprovativos de comissão" ON storage.objects;
CREATE POLICY "Motoqueiro consulta os seus comprovativos de comissão"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'mototaxi-commission-proofs'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

DROP POLICY IF EXISTS "Admin consulta comprovativos de comissão Mototáxi" ON storage.objects;
CREATE POLICY "Admin consulta comprovativos de comissão Mototáxi"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'mototaxi-commission-proofs'
  AND public.has_role(auth.uid(), 'admin')
);
