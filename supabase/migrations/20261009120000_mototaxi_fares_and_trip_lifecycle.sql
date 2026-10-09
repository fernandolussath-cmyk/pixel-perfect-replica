BEGIN;

ALTER TABLE public.mototaxi_ride_requests
  ADD COLUMN IF NOT EXISTS destination_lat double precision,
  ADD COLUMN IF NOT EXISTS destination_lng double precision,
  ADD COLUMN IF NOT EXISTS estimated_distance_m integer,
  ADD COLUMN IF NOT EXISTS fare_estimate_kz integer,
  ADD COLUMN IF NOT EXISTS trip_events jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS arrived_at timestamptz,
  ADD COLUMN IF NOT EXISTS started_at timestamptz,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz;

DO $$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.mototaxi_ride_requests'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.mototaxi_ride_requests DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE public.mototaxi_ride_requests
  ADD CONSTRAINT mototaxi_ride_requests_status_check
  CHECK (status IN ('pendente','aceite','recusado','expirado','cancelado','a_caminho','chegou_passageiro','em_viagem','concluida'));

CREATE INDEX IF NOT EXISTS mototaxi_ride_requests_driver_active_idx
  ON public.mototaxi_ride_requests (driver_id, status, created_at DESC);

NOTIFY pgrst, 'reload schema';
COMMIT;
