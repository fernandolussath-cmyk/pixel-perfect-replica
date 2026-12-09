-- Generate identifiers for new transport records just as the legacy tables did.
ALTER TABLE transport.drivers ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE transport.passengers ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE transport.ride_requests ALTER COLUMN id SET DEFAULT gen_random_uuid();
ALTER TABLE transport.ride_reviews ALTER COLUMN id SET DEFAULT gen_random_uuid();
