-- Ensure the live Bazar do Bie database has the seller payment columns
-- expected by the product detail and seller settings code.
-- Safe to run repeatedly; existing seller records are preserved.

DO $$
BEGIN
  IF to_regclass('public.sellers') IS NULL THEN
    RAISE EXCEPTION
      'The public.sellers table is missing. Apply the initial Bazar do Bie schema to the correct Supabase project first.';
  END IF;
END
$$;

ALTER TABLE public.sellers
  ADD COLUMN IF NOT EXISTS payment_methods text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS payment_details jsonb NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.sellers.payment_methods IS
  'Payment methods selected by the seller.';
COMMENT ON COLUMN public.sellers.payment_details IS
  'Optional payment destination details. Never store PINs or authentication codes.';

-- Refresh PostgREST so the API sees the newly ensured columns.
NOTIFY pgrst, 'reload schema';
