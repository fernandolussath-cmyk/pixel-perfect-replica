BEGIN;

CREATE TABLE IF NOT EXISTS public.mototaxi_live_locations (
  driver_id uuid PRIMARY KEY REFERENCES public.mototaxi_drivers(id) ON DELETE CASCADE,
  lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng double precision NOT NULL CHECK (lng BETWEEN -180 AND 180),
  accuracy_m double precision CHECK (accuracy_m IS NULL OR accuracy_m BETWEEN 0 AND 10000),
  heading double precision CHECK (heading IS NULL OR heading >= 0 AND heading < 360),
  speed_mps double precision CHECK (speed_mps IS NULL OR speed_mps BETWEEN 0 AND 150),
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mototaxi_live_locations_recorded_idx
  ON public.mototaxi_live_locations (recorded_at DESC);

ALTER TABLE public.mototaxi_live_locations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mototaxi_live_locations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.mototaxi_live_locations TO service_role;

COMMENT ON TABLE public.mototaxi_live_locations IS
  'Última posição GPS por motorista; acesso exclusivo ao serviço de transporte no servidor.';

COMMIT;
