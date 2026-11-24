BEGIN;
ALTER TABLE public.affiliates ADD COLUMN IF NOT EXISTS subscription_started_at timestamptz;
ALTER TABLE public.affiliates ADD COLUMN IF NOT EXISTS subscription_expires_at timestamptz;
ALTER TABLE public.affiliates ADD COLUMN IF NOT EXISTS subscription_months integer;

CREATE TABLE IF NOT EXISTS public.affiliate_subscription_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  months integer NOT NULL CHECK (months IN (1,3,6,12)),
  discount_percent numeric(5,2) NOT NULL CHECK (discount_percent >= 0 AND discount_percent <= 17),
  amount_kz integer NOT NULL CHECK (amount_kz > 0),
  approved_months integer CHECK (approved_months IN (1,3,6,12)),
  approved_discount_percent numeric(5,2) CHECK (approved_discount_percent >= 0 AND approved_discount_percent <= 17),
  approved_amount_kz integer CHECK (approved_amount_kz > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  admin_note text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS affiliate_subscription_requests_status_created_idx ON public.affiliate_subscription_requests(status,created_at DESC);
CREATE INDEX IF NOT EXISTS affiliate_subscription_requests_user_idx ON public.affiliate_subscription_requests(user_id,created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS affiliate_subscription_requests_one_pending_per_user ON public.affiliate_subscription_requests(user_id) WHERE status='pending';
ALTER TABLE public.affiliate_subscription_requests ENABLE ROW LEVEL SECURITY;
GRANT ALL ON public.affiliate_subscription_requests TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
