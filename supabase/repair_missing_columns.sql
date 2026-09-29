-- Bazar do Bie: repair columns currently missing from the connected Supabase database.
-- Run this script in Supabase Dashboard > SQL Editor for the SAME project used by Lovable.
-- This script is safe to rerun.

BEGIN;

ALTER TABLE public.sellers
  ADD COLUMN IF NOT EXISTS payment_methods text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD COLUMN IF NOT EXISTS payment_details jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS delivery_location text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_email text NOT NULL DEFAULT '';

COMMIT;

-- Tell PostgREST to refresh its schema cache so the API sees the new columns.
NOTIFY pgrst, 'reload schema';

-- Verify the columns exist after execution.
SELECT table_name, column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (
    (table_name = 'sellers' AND column_name IN ('payment_methods', 'payment_details'))
    OR
    (table_name = 'products' AND column_name IN ('delivery_location', 'contact_email'))
  )
ORDER BY table_name, column_name;
