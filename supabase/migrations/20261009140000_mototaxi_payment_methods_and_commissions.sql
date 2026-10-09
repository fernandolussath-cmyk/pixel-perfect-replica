BEGIN;

ALTER TABLE public.mototaxi_drivers
  ADD COLUMN IF NOT EXISTS accepted_payment_methods text[] NOT NULL DEFAULT ARRAY['Dinheiro']::text[];

ALTER TABLE public.mototaxi_ride_requests
  ADD COLUMN IF NOT EXISTS payment_method text,
  ADD COLUMN IF NOT EXISTS commission_rate_pct numeric(5,2) NOT NULL DEFAULT 5.00,
  ADD COLUMN IF NOT EXISTS commission_amount_kz integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS commission_status text NOT NULL DEFAULT 'pendente',
  ADD COLUMN IF NOT EXISTS commission_paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS commission_payment_reference text;

UPDATE public.mototaxi_ride_requests
SET commission_amount_kz = ROUND(COALESCE(fare_estimate_kz, 0) * 0.05)::integer
WHERE commission_amount_kz = 0 AND fare_estimate_kz IS NOT NULL;

ALTER TABLE public.mototaxi_ride_requests
  DROP CONSTRAINT IF EXISTS mototaxi_ride_requests_commission_status_check;
ALTER TABLE public.mototaxi_ride_requests
  ADD CONSTRAINT mototaxi_ride_requests_commission_status_check
  CHECK (commission_status IN ('pendente', 'pago', 'isento'));

CREATE INDEX IF NOT EXISTS mototaxi_ride_requests_commission_idx
  ON public.mototaxi_ride_requests (commission_status, completed_at DESC);

NOTIFY pgrst, 'reload schema';
COMMIT;
