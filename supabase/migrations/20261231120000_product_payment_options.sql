-- Per-product payment modalities. Existing products and new products default to both.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS payment_options text[] NOT NULL
  DEFAULT ARRAY['delivery', 'advance']::text[];

UPDATE public.products
SET payment_options = ARRAY['delivery', 'advance']::text[]
WHERE payment_options IS NULL OR cardinality(payment_options) = 0;

ALTER TABLE public.products
  ALTER COLUMN payment_options SET DEFAULT ARRAY['delivery', 'advance']::text[];

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'products_payment_options_valid'
      AND conrelid = 'public.products'::regclass
  ) THEN
    ALTER TABLE public.products
      ADD CONSTRAINT products_payment_options_valid
      CHECK (cardinality(payment_options) BETWEEN 1 AND 2
        AND payment_options <@ ARRAY['delivery', 'advance']::text[]);
  END IF;
END $$;
