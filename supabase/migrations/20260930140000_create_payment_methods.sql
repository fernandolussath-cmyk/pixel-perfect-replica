-- Payment methods for buyers and sellers.
-- Keeps payment numbers as TEXT so leading zeroes and country prefixes are preserved.

ALTER TABLE IF EXISTS public.sellers
  ADD COLUMN IF NOT EXISTS payment_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS payment_methods text[] NOT NULL DEFAULT '{}'::text[];

CREATE TABLE IF NOT EXISTS public.payment_methods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  owner_type text NOT NULL DEFAULT 'both'
    CHECK (owner_type IN ('buyer', 'seller', 'both')),
  method_type text NOT NULL
    CHECK (method_type IN (
      'multicaixa_express',
      'unitel_money',
      'bank_transfer',
      'keche',
      'iban',
      'express',
      'cash',
      'other'
    )),
  phone_number text,
  account_holder text,
  bank_name text,
  account_number text,
  iban text,
  is_primary boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_methods_has_payment_detail CHECK (
    NULLIF(trim(COALESCE(phone_number, '')), '') IS NOT NULL
    OR NULLIF(trim(COALESCE(account_number, '')), '') IS NOT NULL
    OR NULLIF(trim(COALESCE(iban, '')), '') IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS payment_methods_user_id_idx
  ON public.payment_methods(user_id);

CREATE INDEX IF NOT EXISTS payment_methods_user_active_idx
  ON public.payment_methods(user_id, is_active);

ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own payment methods" ON public.payment_methods;
CREATE POLICY "Users can view their own payment methods"
  ON public.payment_methods FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can add their own payment methods" ON public.payment_methods;
CREATE POLICY "Users can add their own payment methods"
  ON public.payment_methods FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own payment methods" ON public.payment_methods;
CREATE POLICY "Users can update their own payment methods"
  ON public.payment_methods FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own payment methods" ON public.payment_methods;
CREATE POLICY "Users can delete their own payment methods"
  ON public.payment_methods FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_methods TO authenticated;

CREATE OR REPLACE FUNCTION public.set_payment_methods_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS payment_methods_updated_at ON public.payment_methods;
CREATE TRIGGER payment_methods_updated_at
  BEFORE UPDATE ON public.payment_methods
  FOR EACH ROW EXECUTE FUNCTION public.set_payment_methods_updated_at();

COMMENT ON TABLE public.payment_methods IS
  'Payment details registered by buyers and sellers in Bazar do Bié. Numbers are stored as text.';
COMMENT ON COLUMN public.payment_methods.phone_number IS
  'Payment phone number, stored as text to preserve leading zeroes and +244.';
