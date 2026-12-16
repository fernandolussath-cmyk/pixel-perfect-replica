-- One administrative alert per trip when an in-progress ride exceeds its time threshold.
-- The timer starts at started_at (not at request creation or driver acceptance).
CREATE TABLE IF NOT EXISTS public.mototaxi_trip_duration_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_request_id uuid NOT NULL UNIQUE,
  started_at timestamptz NOT NULL,
  threshold_minutes integer NOT NULL CHECK (threshold_minutes IN (30, 60)),
  elapsed_minutes integer NOT NULL CHECK (elapsed_minutes >= threshold_minutes),
  admin_status text NOT NULL DEFAULT 'novo' CHECK (admin_status IN ('novo','em_atendimento','resolvido')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mototaxi_trip_duration_alerts_created_idx
  ON public.mototaxi_trip_duration_alerts(created_at DESC);
ALTER TABLE public.mototaxi_trip_duration_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mototaxi_trip_duration_alerts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.mototaxi_trip_duration_alerts TO service_role;

CREATE TABLE IF NOT EXISTS transport.trip_duration_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_request_id uuid NOT NULL UNIQUE,
  started_at timestamptz NOT NULL,
  threshold_minutes integer NOT NULL CHECK (threshold_minutes IN (30, 60)),
  elapsed_minutes integer NOT NULL CHECK (elapsed_minutes >= threshold_minutes),
  admin_status text NOT NULL DEFAULT 'novo' CHECK (admin_status IN ('novo','em_atendimento','resolvido')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS transport_trip_duration_alerts_created_idx
  ON transport.trip_duration_alerts(created_at DESC);
ALTER TABLE transport.trip_duration_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON transport.trip_duration_alerts FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA transport TO service_role;
GRANT ALL ON transport.trip_duration_alerts TO service_role;
