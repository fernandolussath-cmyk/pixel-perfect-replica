-- Browser clients must not access transport records directly.
ALTER TABLE transport.drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE transport.passengers ENABLE ROW LEVEL SECURITY;
ALTER TABLE transport.ride_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE transport.ride_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE transport.driver_locations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON SCHEMA transport FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA transport TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA transport TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA transport TO service_role;
