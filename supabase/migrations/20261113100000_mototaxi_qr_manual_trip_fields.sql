BEGIN;

-- Registos presenciais por QR não usam GPS; mantêm o local de partida como texto.
ALTER TABLE public.mototaxi_ride_requests
  ALTER COLUMN pickup_lat DROP NOT NULL,
  ALTER COLUMN pickup_lng DROP NOT NULL;

-- O registo presencial por QR utiliza preço introduzido manualmente.
ALTER TABLE public.mototaxi_ride_requests
  DROP CONSTRAINT IF EXISTS mototaxi_ride_requests_price_mode_check;

ALTER TABLE public.mototaxi_ride_requests
  ADD CONSTRAINT mototaxi_ride_requests_price_mode_check
  CHECK (price_mode = ANY (ARRAY['automatic'::text, 'driver_proposal'::text, 'manual'::text]));

NOTIFY pgrst, 'reload schema';
COMMIT;
