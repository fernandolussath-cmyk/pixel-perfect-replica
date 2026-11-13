BEGIN;

-- Registos presenciais por QR não usam GPS; mantêm o local de partida como texto.
ALTER TABLE public.mototaxi_ride_requests
  ALTER COLUMN pickup_lat DROP NOT NULL,
  ALTER COLUMN pickup_lng DROP NOT NULL;

NOTIFY pgrst, 'reload schema';
COMMIT;
