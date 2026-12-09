-- Isolated transport schema for Bazar do Bié.
-- This migration intentionally does not modify public marketplace tables,
-- marketplace auth configuration, or marketplace application code.

CREATE SCHEMA IF NOT EXISTS transport;

CREATE TABLE IF NOT EXISTS transport.drivers (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL UNIQUE,
  full_name text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  photo_url text,
  vehicle_make text NOT NULL DEFAULT '',
  vehicle_model text NOT NULL DEFAULT '',
  vehicle_color text NOT NULL DEFAULT '',
  vehicle_plate text NOT NULL DEFAULT '',
  municipality text NOT NULL DEFAULT 'Cuito',
  rating numeric NOT NULL DEFAULT 0,
  trips_count integer NOT NULL DEFAULT 0,
  approval_status text NOT NULL DEFAULT 'pendente',
  is_available boolean NOT NULL DEFAULT false,
  lat double precision,
  lng double precision,
  location_updated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  bi_number text,
  photo_path text,
  bi_status text NOT NULL DEFAULT 'pendente',
  test_drive_status text NOT NULL DEFAULT 'pendente',
  test_drive_notes text,
  documents_status text NOT NULL DEFAULT 'pendente',
  vehicle_photo_path text,
  accepted_payment_methods text[] NOT NULL DEFAULT ARRAY['Dinheiro']::text[],
  vehicle_type text NOT NULL DEFAULT 'moto',
  license_photo_path text,
  bi_front_photo_path text,
  bi_back_photo_path text,
  province text
);

CREATE TABLE IF NOT EXISTS transport.passengers (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL UNIQUE,
  full_name text NOT NULL,
  phone text NOT NULL,
  bi_number text NOT NULL,
  photo_path text,
  bi_status text NOT NULL DEFAULT 'pendente',
  terms_accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  province text,
  municipality text
);

CREATE TABLE IF NOT EXISTS transport.ride_requests (
  id uuid PRIMARY KEY,
  passenger_token uuid NOT NULL,
  driver_id uuid NOT NULL REFERENCES transport.drivers(id),
  passenger_name text NOT NULL,
  passenger_phone text NOT NULL,
  pickup_lat double precision,
  pickup_lng double precision,
  pickup_description text NOT NULL DEFAULT '',
  destination_description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pendente',
  accepted_at timestamptz,
  responded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '10 minutes'),
  passenger_user_id uuid,
  destination_lat double precision,
  destination_lng double precision,
  estimated_distance_m integer,
  fare_estimate_kz integer,
  trip_events jsonb NOT NULL DEFAULT '[]'::jsonb,
  arrived_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  payment_method text,
  commission_rate_pct numeric NOT NULL DEFAULT 5.00,
  commission_amount_kz integer NOT NULL DEFAULT 0,
  commission_status text NOT NULL DEFAULT 'pendente',
  commission_paid_at timestamptz,
  commission_payment_reference text,
  commission_payment_date date,
  commission_payment_proof_path text,
  commission_payment_submitted_at timestamptz,
  vehicle_type text NOT NULL DEFAULT 'moto',
  price_mode text NOT NULL DEFAULT 'automatic',
  driver_proposed_fare_kz integer
);

CREATE TABLE IF NOT EXISTS transport.ride_reviews (
  id uuid PRIMARY KEY,
  ride_request_id uuid NOT NULL REFERENCES transport.ride_requests(id),
  driver_id uuid NOT NULL REFERENCES transport.drivers(id),
  rating smallint NOT NULL,
  comment text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS transport.driver_locations (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  driver_id uuid NOT NULL REFERENCES transport.drivers(id) ON DELETE CASCADE,
  ride_request_id uuid REFERENCES transport.ride_requests(id) ON DELETE CASCADE,
  latitude double precision NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  accuracy_m double precision,
  heading_deg double precision,
  speed_mps double precision,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS transport_ride_requests_driver_created_idx
  ON transport.ride_requests(driver_id, created_at DESC);
CREATE INDEX IF NOT EXISTS transport_ride_requests_status_idx
  ON transport.ride_requests(status);
CREATE INDEX IF NOT EXISTS transport_driver_locations_ride_time_idx
  ON transport.driver_locations(ride_request_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS transport_driver_locations_driver_time_idx
  ON transport.driver_locations(driver_id, recorded_at DESC);

REVOKE ALL ON SCHEMA transport FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA transport TO service_role;
GRANT ALL ON ALL TABLES IN SCHEMA transport TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA transport TO service_role;

COMMENT ON SCHEMA transport IS
  'Dados exclusivos do serviço de transporte do Bazar do Bié. Separado do marketplace.';
