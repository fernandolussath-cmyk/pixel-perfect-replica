BEGIN;
CREATE TABLE IF NOT EXISTS public.mototaxi_ride_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ride_request_id uuid NOT NULL UNIQUE REFERENCES public.mototaxi_ride_requests(id) ON DELETE CASCADE,
  driver_id uuid NOT NULL REFERENCES public.mototaxi_drivers(id) ON DELETE CASCADE,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text CHECK (comment IS NULL OR char_length(comment) <= 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS mototaxi_ride_reviews_driver_created_idx
  ON public.mototaxi_ride_reviews (driver_id, created_at DESC);
ALTER TABLE public.mototaxi_ride_reviews ENABLE ROW LEVEL SECURITY;
NOTIFY pgrst, 'reload schema';
COMMIT;