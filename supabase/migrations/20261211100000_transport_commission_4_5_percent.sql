-- Bazar Transportes: comissão única de 4,5% para novas viagens e cálculos futuros.
ALTER TABLE public.mototaxi_ride_requests
  ALTER COLUMN commission_rate_pct SET DEFAULT 4.5;

ALTER TABLE transport.ride_requests
  ALTER COLUMN commission_rate_pct SET DEFAULT 4.5;

NOTIFY pgrst, 'reload schema';
