-- Emergency SOS alerts for both passenger and driver.
-- Keep records server-only in the isolated transport schema and legacy fallback.
CREATE TABLE IF NOT EXISTS public.mototaxi_emergency_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_request_id uuid NOT NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('passageiro','motorista')),
  actor_user_id uuid NOT NULL,
  actor_name text NOT NULL,
  actor_phone text NOT NULL DEFAULT '',
  latitude double precision,
  longitude double precision,
  location_accuracy_m double precision,
  location_source text NOT NULL DEFAULT 'unavailable',
  note text,
  whatsapp_status text NOT NULL DEFAULT 'pending' CHECK (whatsapp_status IN ('pending','sent','failed')),
  whatsapp_message_id text,
  whatsapp_error text,
  admin_status text NOT NULL DEFAULT 'novo' CHECK (admin_status IN ('novo','em_atendimento','resolvido')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mototaxi_emergency_alerts_created_idx
  ON public.mototaxi_emergency_alerts(created_at DESC);
ALTER TABLE public.mototaxi_emergency_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mototaxi_emergency_alerts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.mototaxi_emergency_alerts TO service_role;

CREATE TABLE IF NOT EXISTS transport.emergency_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_request_id uuid NOT NULL,
  actor_role text NOT NULL CHECK (actor_role IN ('passageiro','motorista')),
  actor_user_id uuid NOT NULL,
  actor_name text NOT NULL,
  actor_phone text NOT NULL DEFAULT '',
  latitude double precision,
  longitude double precision,
  location_accuracy_m double precision,
  location_source text NOT NULL DEFAULT 'unavailable',
  note text,
  whatsapp_status text NOT NULL DEFAULT 'pending' CHECK (whatsapp_status IN ('pending','sent','failed')),
  whatsapp_message_id text,
  whatsapp_error text,
  admin_status text NOT NULL DEFAULT 'novo' CHECK (admin_status IN ('novo','em_atendimento','resolvido')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS transport_emergency_alerts_created_idx
  ON transport.emergency_alerts(created_at DESC);
ALTER TABLE transport.emergency_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON SCHEMA transport FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA transport TO service_role;
GRANT ALL ON transport.emergency_alerts TO service_role;
