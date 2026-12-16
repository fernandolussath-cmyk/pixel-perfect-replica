CREATE TABLE IF NOT EXISTS public.mototaxi_driver_locations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  driver_id uuid NOT NULL REFERENCES public.mototaxi_drivers(id) ON DELETE CASCADE,
  ride_request_id uuid REFERENCES public.mototaxi_ride_requests(id) ON DELETE CASCADE,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy_m double precision,
  heading_deg double precision,
  speed_mps double precision,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS mototaxi_driver_locations_driver_time_idx
  ON public.mototaxi_driver_locations(driver_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS mototaxi_driver_locations_ride_time_idx
  ON public.mototaxi_driver_locations(ride_request_id, recorded_at DESC);

ALTER TABLE public.mototaxi_driver_locations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.mototaxi_driver_locations FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.mototaxi_driver_locations TO service_role;

NOTIFY pgrst, 'reload schema';