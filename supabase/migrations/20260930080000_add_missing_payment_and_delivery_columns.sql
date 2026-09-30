-- Restore columns used by the seller payment form and product approval form.
-- Idempotent: safe to apply when one or more columns already exist.
-- Existing rows are preserved; new rows receive empty defaults until configured.

ALTER TABLE public.sellers
  ADD COLUMN IF NOT EXISTS payment_methods text[] NOT NULL DEFAULT '{}'::text[],
  ADD COLUMN IF NOT EXISTS payment_details jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS delivery_location text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_email text NOT NULL DEFAULT '';

COMMENT ON COLUMN public.sellers.payment_methods IS
  'Payment methods selected by the seller, e.g. keche, iban, express.';
COMMENT ON COLUMN public.sellers.payment_details IS
  'Payment destination details keyed by payment method. Do not store PINs or secret authentication codes.';
COMMENT ON COLUMN public.products.delivery_location IS
  'Publicly displayed delivery/pickup location for the product.';
COMMENT ON COLUMN public.products.contact_email IS
  'Optional contact email for the product listing.';

-- Refresh PostgREST schema cache so the application can see the new columns.
NOTIFY pgrst, 'reload schema';
