-- Finalize the seller payment-method storage used by the Lovable app.
-- Only method names are stored: keche, iban and express.
-- No payment numbers, IBANs, account numbers or credentials are created here.

DO $$
BEGIN
  IF to_regclass('public.sellers') IS NULL THEN
    RAISE EXCEPTION
      'The public.sellers table is missing. Apply the Bazar do Bie baseline schema first.';
  END IF;
END
$$;

ALTER TABLE public.sellers
  ADD COLUMN IF NOT EXISTS payment_methods text[] NOT NULL DEFAULT ARRAY[]::text[];

-- Preserve compatible selections from the previous JSON representation
-- when that legacy column exists. No financial account data is copied.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'sellers'
      AND column_name = 'payment_details'
  ) THEN
    UPDATE public.sellers
    SET payment_methods = ARRAY(
      SELECT method
      FROM jsonb_array_elements_text(COALESCE(payment_details->'methods', '[]'::jsonb)) AS item(method)
      WHERE method IN ('keche', 'iban', 'express')
    )
    WHERE COALESCE(array_length(payment_methods, 1), 0) = 0
      AND jsonb_typeof(payment_details->'methods') = 'array';
  END IF;
END
$$;

COMMENT ON COLUMN public.sellers.payment_methods IS
  'Accepted payment methods selected by the seller: keche, iban or express. Method names only.';

NOTIFY pgrst, 'reload schema';
