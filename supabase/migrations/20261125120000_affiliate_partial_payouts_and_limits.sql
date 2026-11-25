-- Foundation for configurable limits and partial payout allocation; legacy commission rows are preserved.
BEGIN;
CREATE TABLE IF NOT EXISTS public.affiliate_program_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  minimum_payout_kz numeric(14,2) NOT NULL DEFAULT 5000 CHECK (minimum_payout_kz >= 0),
  daily_payout_limit_kz numeric(14,2) NOT NULL DEFAULT 25000 CHECK (daily_payout_limit_kz >= 0),
  referral_reward_percent numeric(5,2) NOT NULL DEFAULT 5 CHECK (referral_reward_percent >= 0 AND referral_reward_percent <= 100),
  referral_reward_months integer NOT NULL DEFAULT 6 CHECK (referral_reward_months BETWEEN 1 AND 36),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);
INSERT INTO public.affiliate_program_settings(id) VALUES(true) ON CONFLICT(id) DO NOTHING;
ALTER TABLE public.affiliate_program_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.affiliate_program_settings TO authenticated;
GRANT ALL ON public.affiliate_program_settings TO service_role;
DROP POLICY IF EXISTS affiliate_settings_admin_read ON public.affiliate_program_settings;
CREATE POLICY affiliate_settings_admin_read ON public.affiliate_program_settings
FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

-- Each payout request may reserve slices of existing commission rows without splitting
-- or violating the unique sale/reservation constraints on affiliate_commissions.
CREATE TABLE IF NOT EXISTS public.affiliate_payout_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_request_id uuid NOT NULL REFERENCES public.affiliate_payout_requests(id) ON DELETE RESTRICT,
  commission_id uuid NOT NULL REFERENCES public.affiliate_commissions(id) ON DELETE RESTRICT,
  amount_kz numeric(14,2) NOT NULL CHECK (amount_kz > 0),
  status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','paid','released')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(payout_request_id,commission_id)
);
CREATE INDEX IF NOT EXISTS affiliate_payout_allocations_commission_idx ON public.affiliate_payout_allocations(commission_id,status);
ALTER TABLE public.affiliate_payout_allocations ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.affiliate_payout_allocations TO authenticated;
GRANT ALL ON public.affiliate_payout_allocations TO service_role;
DROP POLICY IF EXISTS affiliate_payout_allocations_admin_read ON public.affiliate_payout_allocations;
CREATE POLICY affiliate_payout_allocations_admin_read ON public.affiliate_payout_allocations
FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
NOTIFY pgrst,'reload schema';
COMMIT;
