-- Store only the seller's accepted payment-method names.
-- No phone numbers, IBANs, bank accounts or payment credentials are collected.

ALTER TABLE IF EXISTS public.sellers
  ADD COLUMN IF NOT EXISTS payment_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS payment_methods text[] NOT NULL DEFAULT '{}'::text[];

COMMENT ON COLUMN public.sellers.payment_methods IS
  'Payment methods accepted by the seller, e.g. keche, iban, express. Contains method names only.';
COMMENT ON COLUMN public.sellers.payment_details IS
  'Compatibility JSON containing accepted payment method names only; no financial account details.';
