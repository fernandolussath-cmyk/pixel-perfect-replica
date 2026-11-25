-- One-level affiliate recruitment relationship and auditable reward ledger foundation.
BEGIN;
ALTER TABLE public.affiliates
  ADD COLUMN IF NOT EXISTS recruited_by_affiliate_id uuid REFERENCES public.affiliates(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS recruited_at timestamptz,
  ADD COLUMN IF NOT EXISTS recruitment_locked boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS affiliates_recruited_by_idx ON public.affiliates(recruited_by_affiliate_id);

CREATE TABLE IF NOT EXISTS public.affiliate_recruitment_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recruiter_affiliate_id uuid NOT NULL REFERENCES public.affiliates(id) ON DELETE RESTRICT,
  recruited_affiliate_id uuid NOT NULL REFERENCES public.affiliates(id) ON DELETE RESTRICT,
  source_commission_id uuid NOT NULL REFERENCES public.affiliate_commissions(id) ON DELETE RESTRICT,
  eligible_commission_amount_kz numeric(14,2) NOT NULL CHECK (eligible_commission_amount_kz >= 0),
  percent numeric(5,2) NOT NULL CHECK (percent >= 0 AND percent <= 100),
  reward_amount_kz numeric(14,2) NOT NULL CHECK (reward_amount_kz >= 0),
  status text NOT NULL DEFAULT 'aguarda_confirmacao' CHECK (status IN ('aguarda_confirmacao','disponivel','solicitada','paga','anulada')),
  reward_window_started_at timestamptz NOT NULL,
  reward_window_expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz,
  UNIQUE(source_commission_id)
);
CREATE INDEX IF NOT EXISTS affiliate_recruitment_rewards_recruiter_status_idx
 ON public.affiliate_recruitment_rewards(recruiter_affiliate_id,status,created_at DESC);
ALTER TABLE public.affiliate_recruitment_rewards ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.affiliate_recruitment_rewards TO authenticated;
GRANT ALL ON public.affiliate_recruitment_rewards TO service_role;
DROP POLICY IF EXISTS affiliate_recruitment_rewards_read ON public.affiliate_recruitment_rewards;
CREATE POLICY affiliate_recruitment_rewards_read ON public.affiliate_recruitment_rewards
FOR SELECT TO authenticated USING (
  EXISTS (SELECT 1 FROM public.affiliates a WHERE a.id=recruiter_affiliate_id AND a.user_id=auth.uid())
  OR public.has_role(auth.uid(),'admin')
);
NOTIFY pgrst,'reload schema';
COMMIT;
