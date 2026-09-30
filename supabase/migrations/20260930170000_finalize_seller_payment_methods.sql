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

-- Preserve any previously saved selections that were temporarily kept in
-- payment_details.methods while moving to the dedicated column.
UPDATE public.sellers
SET payment_methods = ARRAY(
  SELECT method
  FROM jsonb_array_elements_text(COALESCE(payment_details->'methods', '[]'::jsonb)) AS item(method)
  WHERE method IN ('keche', 'iban', 'express')
)
WHERE COALESCE(array_length(payment_methods, 1), 0) = 0
  AND jsonb_typeof(payment_details->'methods') = 'array';

COMMENT ON COLUMN public.sellers.payment_methods IS
  'Accepted payment methods selected by the seller: keche, iban or express. Method names only.';

NOTIFY pgrst, 'reload schema';
