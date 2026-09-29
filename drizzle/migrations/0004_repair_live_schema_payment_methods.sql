-- Repair missing live-schema fields used by the seller dashboard.
-- Safe to run even when earlier migrations were already applied.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS delivery_location text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_email text NOT NULL DEFAULT '';

ALTER TABLE public.sellers
  ADD COLUMN IF NOT EXISTS payment_methods text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS payment_details jsonb NOT NULL DEFAULT '{}'::jsonb;

-- Ensure the checkout table has the complete buyer/payment fields used by the current app.
CREATE TABLE IF NOT EXISTS public.product_reservations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  seller_id uuid NOT NULL REFERENCES public.sellers(id) ON DELETE CASCADE,
  buyer_name text NOT NULL,
  buyer_phone text NOT NULL,
  buyer_address text NOT NULL DEFAULT '',
  public_landmarks text NOT NULL DEFAULT '',
  payment_method text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'confirmed', 'expired_sold', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  resolved_at timestamptz
);

ALTER TABLE public.product_reservations
  ADD COLUMN IF NOT EXISTS buyer_address text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS public_landmarks text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS product_reservations_expiry_idx
  ON public.product_reservations (status, expires_at);
CREATE INDEX IF NOT EXISTS product_reservations_product_idx
  ON public.product_reservations (product_id, status);

ALTER TABLE public.product_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_reservations FROM anon, authenticated;
GRANT ALL ON public.product_reservations TO service_role;

-- These singleton rows are required because the settings UI updates id = true.
INSERT INTO public.site_settings (id) VALUES (true)
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.bank_settings (id) VALUES (true)
ON CONFLICT (id) DO NOTHING;

-- Refresh PostgREST's cached view of the database schema.
NOTIFY pgrst, 'reload schema';
