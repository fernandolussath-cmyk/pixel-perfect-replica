-- Professional affiliate operations: partial withdrawals, one-level referrals, audit and settings.
BEGIN;

-- Membership state already used by the paid admission flow.
ALTER TABLE public.affiliates
  ADD COLUMN IF NOT EXISTS subscription_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS subscription_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS subscription_months integer,
  ADD COLUMN IF NOT EXISTS recruited_by_affiliate_id uuid REFERENCES public.affiliates(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS recruited_at timestamptz,
  ADD COLUMN IF NOT EXISTS recruitment_locked boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS block_reason text;
CREATE INDEX IF NOT EXISTS affiliates_recruited_by_idx ON public.affiliates(recruited_by_affiliate_id);

-- Configurable controls. No sensitive bank data is stored here.
CREATE TABLE IF NOT EXISTS public.affiliate_program_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  minimum_payout_kz numeric(14,2) NOT NULL DEFAULT 5000 CHECK (minimum_payout_kz >= 0),
  daily_payout_limit_kz numeric(14,2) NOT NULL DEFAULT 25000 CHECK (daily_payout_limit_kz >= 0),
  referral_reward_percent numeric(5,2) NOT NULL DEFAULT 5 CHECK (referral_reward_percent >= 0 AND referral_reward_percent <= 100),
  referral_reward_months integer NOT NULL DEFAULT 6 CHECK (referral_reward_months BETWEEN 1 AND 36),
  processing_hours_min integer NOT NULL DEFAULT 24 CHECK (processing_hours_min >= 1),
  processing_hours_max integer NOT NULL DEFAULT 72 CHECK (processing_hours_max >= processing_hours_min),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

-- Earlier incremental migration 20261125120000 may have created this table
-- without the processing-window fields. Add them idempotently before using them.
ALTER TABLE public.affiliate_program_settings
  ADD COLUMN IF NOT EXISTS processing_hours_min integer NOT NULL DEFAULT 24,
  ADD COLUMN IF NOT EXISTS processing_hours_max integer NOT NULL DEFAULT 72;
ALTER TABLE public.affiliate_program_settings
  DROP CONSTRAINT IF EXISTS affiliate_program_settings_processing_window_check;
ALTER TABLE public.affiliate_program_settings
  ADD CONSTRAINT affiliate_program_settings_processing_window_check
  CHECK (processing_hours_min >= 1 AND processing_hours_max >= processing_hours_min);

INSERT INTO public.affiliate_program_settings(id) VALUES(true) ON CONFLICT(id) DO NOTHING;
ALTER TABLE public.affiliate_program_settings ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.affiliate_program_settings TO authenticated;
GRANT ALL ON public.affiliate_program_settings TO service_role;
DROP POLICY IF EXISTS affiliate_settings_admin_read ON public.affiliate_program_settings;
CREATE POLICY affiliate_settings_admin_read ON public.affiliate_program_settings
FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

-- Partial allocations reserve portions of existing commissions/rewards without splitting
-- the unique sale/reservation rows or rewriting historical financial amounts.
CREATE TABLE IF NOT EXISTS public.affiliate_payout_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_request_id uuid NOT NULL REFERENCES public.affiliate_payout_requests(id) ON DELETE RESTRICT,
  commission_id uuid REFERENCES public.affiliate_commissions(id) ON DELETE RESTRICT,
  recruitment_reward_id uuid,
  amount_kz numeric(14,2) NOT NULL CHECK (amount_kz > 0),
  status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','paid','released')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT affiliate_payout_allocations_one_source CHECK (
    (commission_id IS NOT NULL AND recruitment_reward_id IS NULL)
    OR (commission_id IS NULL AND recruitment_reward_id IS NOT NULL)
  )
);

-- Upgrade allocations created by 20261125120000: the earlier table required
-- commission_id and could not represent partial reservations of referral rewards.
ALTER TABLE public.affiliate_payout_allocations
  ADD COLUMN IF NOT EXISTS recruitment_reward_id uuid;
ALTER TABLE public.affiliate_payout_allocations
  ALTER COLUMN commission_id DROP NOT NULL;
ALTER TABLE public.affiliate_payout_allocations
  DROP CONSTRAINT IF EXISTS affiliate_payout_allocations_one_source;
ALTER TABLE public.affiliate_payout_allocations
  ADD CONSTRAINT affiliate_payout_allocations_one_source CHECK (
    (commission_id IS NOT NULL AND recruitment_reward_id IS NULL)
    OR (commission_id IS NULL AND recruitment_reward_id IS NOT NULL)
  );
CREATE UNIQUE INDEX IF NOT EXISTS affiliate_payout_allocations_request_commission_uidx
  ON public.affiliate_payout_allocations(payout_request_id,commission_id)
  WHERE commission_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS affiliate_payout_allocations_request_reward_uidx
  ON public.affiliate_payout_allocations(payout_request_id,recruitment_reward_id)
  WHERE recruitment_reward_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS affiliate_payout_allocations_commission_idx
  ON public.affiliate_payout_allocations(commission_id,status) WHERE commission_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS affiliate_payout_allocations_reward_idx
  ON public.affiliate_payout_allocations(recruitment_reward_id,status) WHERE recruitment_reward_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS affiliate_payout_allocations_request_idx
  ON public.affiliate_payout_allocations(payout_request_id,status);
ALTER TABLE public.affiliate_payout_allocations ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.affiliate_payout_allocations TO authenticated;
GRANT ALL ON public.affiliate_payout_allocations TO service_role;
DROP POLICY IF EXISTS affiliate_payout_allocations_admin_read ON public.affiliate_payout_allocations;
CREATE POLICY affiliate_payout_allocations_admin_read ON public.affiliate_payout_allocations
FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));

-- Keep older all-balance payout rows in the allocation ledger. These are history,
-- not new payments; this only records already linked historical reservations.
INSERT INTO public.affiliate_payout_allocations(payout_request_id,commission_id,amount_kz,status,created_at)
SELECT c.payout_request_id,c.id,c.amount_kz,
       CASE WHEN p.status='pago' THEN 'paid'
            WHEN p.status='em_analise' THEN 'reserved'
            ELSE 'released' END,
       COALESCE(p.requested_at,c.created_at)
FROM public.affiliate_commissions c
JOIN public.affiliate_payout_requests p ON p.id=c.payout_request_id
WHERE c.payout_request_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.affiliate_payout_allocations a
    WHERE a.payout_request_id=c.payout_request_id AND a.commission_id=c.id
  );

-- Add workflow and audit fields without removing any existing payout records.
ALTER TABLE public.affiliate_payout_requests
  ADD COLUMN IF NOT EXISTS client_request_key uuid,
  ADD COLUMN IF NOT EXISTS payment_date date,
  ADD COLUMN IF NOT EXISTS payment_reference text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS payment_observation text NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS affiliate_payout_requests_client_key_uidx
  ON public.affiliate_payout_requests(affiliate_id,client_request_key)
  WHERE client_request_key IS NOT NULL;
ALTER TABLE public.affiliate_payout_requests DROP CONSTRAINT IF EXISTS affiliate_payout_requests_status_check;
ALTER TABLE public.affiliate_payout_requests
  ADD CONSTRAINT affiliate_payout_requests_status_check
  CHECK (status IN ('em_analise','em_processamento','pago','rejeitado','cancelado'));

CREATE TABLE IF NOT EXISTS public.affiliate_payout_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payout_request_id uuid NOT NULL REFERENCES public.affiliate_payout_requests(id) ON DELETE RESTRICT,
  old_status text,
  new_status text NOT NULL,
  note text NOT NULL DEFAULT '',
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS affiliate_payout_status_history_request_idx
  ON public.affiliate_payout_status_history(payout_request_id,changed_at DESC);
ALTER TABLE public.affiliate_payout_status_history ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.affiliate_payout_status_history TO authenticated;
GRANT ALL ON public.affiliate_payout_status_history TO service_role;
DROP POLICY IF EXISTS affiliate_payout_history_read ON public.affiliate_payout_status_history;
CREATE POLICY affiliate_payout_history_read ON public.affiliate_payout_status_history
FOR SELECT TO authenticated USING (
  public.has_role(auth.uid(),'admin')
  OR EXISTS (
    SELECT 1 FROM public.affiliate_payout_requests r
    JOIN public.affiliates a ON a.id=r.affiliate_id
    WHERE r.id=payout_request_id AND a.user_id=auth.uid()
  )
);

-- Capture the recruitment attribution at account creation. The code is immutable after
-- creation, is separate from product ?ref= and legacy partner_code attribution.
CREATE TABLE IF NOT EXISTS public.affiliate_recruitment_attributions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  referred_user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  recruiter_affiliate_id uuid NOT NULL REFERENCES public.affiliates(id) ON DELETE RESTRICT,
  referral_code_snapshot text NOT NULL,
  status text NOT NULL DEFAULT 'captured' CHECK (status IN ('captured','reviewed','suspicious','rejected')),
  review_note text NOT NULL DEFAULT '',
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS affiliate_recruitment_attributions_recruiter_idx
  ON public.affiliate_recruitment_attributions(recruiter_affiliate_id,created_at DESC);
ALTER TABLE public.affiliate_recruitment_attributions ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.affiliate_recruitment_attributions TO authenticated;
GRANT ALL ON public.affiliate_recruitment_attributions TO service_role;
DROP POLICY IF EXISTS affiliate_recruitment_attributions_read ON public.affiliate_recruitment_attributions;
CREATE POLICY affiliate_recruitment_attributions_read ON public.affiliate_recruitment_attributions
FOR SELECT TO authenticated USING (
  public.has_role(auth.uid(),'admin')
  OR EXISTS (
    SELECT 1 FROM public.affiliates a
    WHERE a.id=recruiter_affiliate_id AND a.user_id=auth.uid()
  )
);

CREATE OR REPLACE FUNCTION public.capture_affiliate_recruitment_attribution()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  v_code text;
  v_recruiter public.affiliates%ROWTYPE;
BEGIN
  v_code := upper(trim(COALESCE(NEW.raw_user_meta_data->>'affiliate_referral_code','')));
  IF v_code='' THEN RETURN NEW; END IF;

  SELECT * INTO v_recruiter
  FROM public.affiliates
  WHERE upper(code)=v_code AND affiliate_type='user' AND status='active'
    AND subscription_expires_at>now()
  LIMIT 1;
  IF NOT FOUND OR v_recruiter.user_id=NEW.id THEN RETURN NEW; END IF;

  INSERT INTO public.affiliate_recruitment_attributions(
    referred_user_id,recruiter_affiliate_id,referral_code_snapshot
  ) VALUES(NEW.id,v_recruiter.id,v_recruiter.code)
  ON CONFLICT(referred_user_id) DO NOTHING;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS auth_user_affiliate_recruitment ON auth.users;
CREATE TRIGGER auth_user_affiliate_recruitment
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.capture_affiliate_recruitment_attribution();

-- Referral reward ledger: one reward per real direct product commission.
CREATE TABLE IF NOT EXISTS public.affiliate_recruitment_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recruiter_affiliate_id uuid NOT NULL REFERENCES public.affiliates(id) ON DELETE RESTRICT,
  recruited_affiliate_id uuid NOT NULL REFERENCES public.affiliates(id) ON DELETE RESTRICT,
  source_commission_id uuid NOT NULL UNIQUE REFERENCES public.affiliate_commissions(id) ON DELETE RESTRICT,
  eligible_commission_amount_kz numeric(14,2) NOT NULL CHECK (eligible_commission_amount_kz >= 0),
  percent numeric(5,2) NOT NULL CHECK (percent >= 0 AND percent <= 100),
  reward_amount_kz numeric(14,2) NOT NULL CHECK (reward_amount_kz >= 0),
  status text NOT NULL DEFAULT 'disponivel'
    CHECK (status IN ('aguarda_confirmacao','disponivel','solicitada','paga','anulada')),
  reward_window_started_at timestamptz NOT NULL,
  reward_window_expires_at timestamptz NOT NULL,
  payout_request_id uuid REFERENCES public.affiliate_payout_requests(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);

-- The earlier referral-foundation migration created this ledger without the
-- payout link; add the column before partial payout allocations reference it.
ALTER TABLE public.affiliate_recruitment_rewards
  ADD COLUMN IF NOT EXISTS payout_request_id uuid
  REFERENCES public.affiliate_payout_requests(id) ON DELETE SET NULL;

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

ALTER TABLE public.affiliate_payout_allocations
  DROP CONSTRAINT IF EXISTS affiliate_payout_allocations_recruitment_reward_id_fkey;
ALTER TABLE public.affiliate_payout_allocations
  ADD CONSTRAINT affiliate_payout_allocations_recruitment_reward_id_fkey
  FOREIGN KEY (recruitment_reward_id) REFERENCES public.affiliate_recruitment_rewards(id) ON DELETE RESTRICT;

CREATE TABLE IF NOT EXISTS public.affiliate_status_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  affiliate_id uuid NOT NULL REFERENCES public.affiliates(id) ON DELETE RESTRICT,
  old_status text,
  new_status text NOT NULL,
  reason text NOT NULL DEFAULT '',
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS affiliate_status_history_affiliate_idx
  ON public.affiliate_status_history(affiliate_id,changed_at DESC);
ALTER TABLE public.affiliate_status_history ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.affiliate_status_history TO authenticated;
GRANT ALL ON public.affiliate_status_history TO service_role;
DROP POLICY IF EXISTS affiliate_status_history_read ON public.affiliate_status_history;
CREATE POLICY affiliate_status_history_read ON public.affiliate_status_history
FOR SELECT TO authenticated USING (
  public.has_role(auth.uid(),'admin')
  OR EXISTS (SELECT 1 FROM public.affiliates a WHERE a.id=affiliate_id AND a.user_id=auth.uid())
);

CREATE OR REPLACE FUNCTION public.create_affiliate_recruitment_reward()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  v_recruited public.affiliates%ROWTYPE;
  v_settings public.affiliate_program_settings%ROWTYPE;
  v_window_end timestamptz;
BEGIN
  IF NEW.status='anulada' THEN
    UPDATE public.affiliate_recruitment_rewards
    SET status='anulada'
    WHERE source_commission_id=NEW.id AND status<>'paga';
    RETURN NEW;
  END IF;
  IF NEW.status<>'disponivel' OR TG_OP='UPDATE' AND OLD.status='disponivel' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_recruited FROM public.affiliates WHERE id=NEW.affiliate_id;
  IF NOT FOUND OR v_recruited.recruited_by_affiliate_id IS NULL OR v_recruited.subscription_started_at IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT * INTO v_settings FROM public.affiliate_program_settings WHERE id=true;
  v_window_end := v_recruited.subscription_started_at + make_interval(months=>COALESCE(v_settings.referral_reward_months,6));
  IF NEW.created_at < v_recruited.subscription_started_at OR NEW.created_at >= v_window_end THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.affiliate_recruitment_rewards(
    recruiter_affiliate_id,recruited_affiliate_id,source_commission_id,
    eligible_commission_amount_kz,percent,reward_amount_kz,status,
    reward_window_started_at,reward_window_expires_at
  ) VALUES(
    v_recruited.recruited_by_affiliate_id,v_recruited.id,NEW.id,
    NEW.amount_kz,COALESCE(v_settings.referral_reward_percent,5),
    round(NEW.amount_kz*COALESCE(v_settings.referral_reward_percent,5)/100,2),
    'disponivel',v_recruited.subscription_started_at,v_window_end
  ) ON CONFLICT(source_commission_id) DO NOTHING;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS affiliate_recruitment_reward_from_commission ON public.affiliate_commissions;
CREATE TRIGGER affiliate_recruitment_reward_from_commission
AFTER INSERT OR UPDATE OF status ON public.affiliate_commissions
FOR EACH ROW EXECUTE FUNCTION public.create_affiliate_recruitment_reward();

-- If the administrator confirms a recruitment link after the recruited affiliate
-- already has eligible delivered sales, create those missing rewards exactly once.
CREATE OR REPLACE FUNCTION public.backfill_affiliate_recruitment_rewards_on_link()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $
DECLARE
  v_settings public.affiliate_program_settings%ROWTYPE;
  v_window_end timestamptz;
BEGIN
  IF NEW.recruited_by_affiliate_id IS NULL OR NEW.subscription_started_at IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW.recruited_by_affiliate_id IS NOT DISTINCT FROM OLD.recruited_by_affiliate_id THEN
      RETURN NEW;
    END IF;
  END IF;

  SELECT * INTO v_settings FROM public.affiliate_program_settings WHERE id=true;
  v_window_end := NEW.subscription_started_at + make_interval(months=>COALESCE(v_settings.referral_reward_months,6));

  INSERT INTO public.affiliate_recruitment_rewards(
    recruiter_affiliate_id,recruited_affiliate_id,source_commission_id,
    eligible_commission_amount_kz,percent,reward_amount_kz,status,
    reward_window_started_at,reward_window_expires_at
  )
  SELECT NEW.recruited_by_affiliate_id,NEW.id,c.id,c.amount_kz,
    COALESCE(v_settings.referral_reward_percent,5),
    round(c.amount_kz*COALESCE(v_settings.referral_reward_percent,5)/100,2),
    'disponivel',NEW.subscription_started_at,v_window_end
  FROM public.affiliate_commissions c
  WHERE c.affiliate_id=NEW.id
    AND c.status IN ('disponivel','solicitada','paga')
    AND c.created_at>=NEW.subscription_started_at
    AND c.created_at<v_window_end
  ON CONFLICT(source_commission_id) DO NOTHING;

  RETURN NEW;
END $;
DROP TRIGGER IF EXISTS affiliate_recruitment_reward_backfill ON public.affiliates;
CREATE TRIGGER affiliate_recruitment_reward_backfill
AFTER INSERT OR UPDATE OF recruited_by_affiliate_id ON public.affiliates
FOR EACH ROW EXECUTE FUNCTION public.backfill_affiliate_recruitment_rewards_on_link();

REVOKE ALL ON FUNCTION public.backfill_affiliate_recruitment_rewards_on_link() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.capture_affiliate_recruitment_attribution() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_affiliate_recruitment_reward() FROM PUBLIC, anon, authenticated;

-- A request reserves direct product commissions and recruitment rewards as separate
-- ledger entries. The affiliate row lock serializes concurrent requests from the same account.
DROP FUNCTION IF EXISTS public.request_affiliate_payout();
CREATE OR REPLACE FUNCTION public.request_affiliate_payout(
  _amount numeric,
  _client_request_key uuid DEFAULT NULL
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  v_affiliate_id uuid;
  v_minimum numeric(14,2);
  v_daily_limit numeric(14,2);
  v_daily_used numeric(14,2);
  v_available numeric(14,2);
  v_remaining numeric(14,2);
  v_request_id uuid;
  v_source record;
  v_piece numeric(14,2);
  v_day_start timestamptz;
  v_day_end timestamptz;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sessão inválida.'; END IF;
  IF _amount IS NULL OR _amount<=0 THEN RAISE EXCEPTION 'Introduz um valor válido.'; END IF;

  SELECT id INTO v_affiliate_id FROM public.affiliates
  WHERE user_id=auth.uid() AND affiliate_type='user' AND status='active'
    AND (subscription_expires_at IS NULL OR subscription_expires_at>now())
  FOR UPDATE;
  IF v_affiliate_id IS NULL THEN RAISE EXCEPTION 'A conta de afiliado não está activa ou a adesão expirou.'; END IF;

  IF _client_request_key IS NOT NULL THEN
    SELECT id INTO v_request_id FROM public.affiliate_payout_requests
    WHERE affiliate_id=v_affiliate_id AND client_request_key=_client_request_key;
    IF v_request_id IS NOT NULL THEN RETURN v_request_id; END IF;
  END IF;

  SELECT minimum_payout_kz,daily_payout_limit_kz
  INTO v_minimum,v_daily_limit FROM public.affiliate_program_settings WHERE id=true;
  v_minimum:=COALESCE(v_minimum,5000);
  v_daily_limit:=COALESCE(v_daily_limit,25000);
  IF _amount<v_minimum THEN RAISE EXCEPTION 'O levantamento mínimo é % Kz.',v_minimum; END IF;

  v_day_start := date_trunc('day',now() AT TIME ZONE 'Africa/Luanda') AT TIME ZONE 'Africa/Luanda';
  v_day_end := v_day_start + interval '1 day';
  SELECT COALESCE(sum(amount_kz),0) INTO v_daily_used
  FROM public.affiliate_payout_requests
  WHERE affiliate_id=v_affiliate_id
    AND requested_at>=v_day_start AND requested_at<v_day_end
    AND status NOT IN ('rejeitado','cancelado');
  IF v_daily_used+_amount>v_daily_limit THEN
    RAISE EXCEPTION 'O limite diário é % Kz. Já solicitaste % Kz hoje.',v_daily_limit,v_daily_used;
  END IF;

  SELECT
    COALESCE((SELECT sum(c.amount_kz-COALESCE(a.used,0))
      FROM public.affiliate_commissions c
      LEFT JOIN LATERAL (
        SELECT sum(amount_kz) AS used FROM public.affiliate_payout_allocations
        WHERE commission_id=c.id AND status IN ('reserved','paid')
      ) a ON true
      WHERE c.affiliate_id=v_affiliate_id AND c.status IN ('disponivel','solicitada')
        AND c.amount_kz>COALESCE(a.used,0)),0)
    +
    COALESCE((SELECT sum(r.reward_amount_kz-COALESCE(a.used,0))
      FROM public.affiliate_recruitment_rewards r
      LEFT JOIN LATERAL (
        SELECT sum(amount_kz) AS used FROM public.affiliate_payout_allocations
        WHERE recruitment_reward_id=r.id AND status IN ('reserved','paid')
      ) a ON true
      WHERE r.recruiter_affiliate_id=v_affiliate_id AND r.status IN ('disponivel','solicitada')
        AND r.reward_amount_kz>COALESCE(a.used,0)),0)
  INTO v_available;
  IF _amount>COALESCE(v_available,0) THEN RAISE EXCEPTION 'Saldo disponível insuficiente. Saldo actual: % Kz.',COALESCE(v_available,0); END IF;

  INSERT INTO public.affiliate_payout_requests(affiliate_id,amount_kz,status,client_request_key)
  VALUES(v_affiliate_id,_amount,'em_analise',_client_request_key)
  RETURNING id INTO v_request_id;
  v_remaining:=_amount;

  FOR v_source IN
    SELECT c.id,c.amount_kz-COALESCE((
      SELECT sum(a.amount_kz) FROM public.affiliate_payout_allocations a
      WHERE a.commission_id=c.id AND a.status IN ('reserved','paid')
    ),0) AS remaining
    FROM public.affiliate_commissions c
    WHERE c.affiliate_id=v_affiliate_id AND c.status IN ('disponivel','solicitada')
    ORDER BY c.created_at,c.id
    FOR UPDATE OF c
  LOOP
    EXIT WHEN v_remaining<=0;
    IF v_source.remaining<=0 THEN CONTINUE; END IF;
    v_piece:=LEAST(v_remaining,v_source.remaining);
    INSERT INTO public.affiliate_payout_allocations(payout_request_id,commission_id,amount_kz,status)
    VALUES(v_request_id,v_source.id,v_piece,'reserved');
    UPDATE public.affiliate_commissions c
    SET status=CASE WHEN COALESCE((
      SELECT sum(a.amount_kz) FROM public.affiliate_payout_allocations a
      WHERE a.commission_id=c.id AND a.status IN ('reserved','paid')
    ),0)>=c.amount_kz THEN 'solicitada' ELSE c.status END,
    payout_request_id=CASE WHEN COALESCE((
      SELECT sum(a.amount_kz) FROM public.affiliate_payout_allocations a
      WHERE a.commission_id=c.id AND a.status IN ('reserved','paid')
    ),0)>=c.amount_kz THEN v_request_id ELSE c.payout_request_id END
    WHERE c.id=v_source.id;
    v_remaining:=v_remaining-v_piece;
  END LOOP;

  FOR v_source IN
    SELECT r.id,r.reward_amount_kz-COALESCE((
      SELECT sum(a.amount_kz) FROM public.affiliate_payout_allocations a
      WHERE a.recruitment_reward_id=r.id AND a.status IN ('reserved','paid')
    ),0) AS remaining
    FROM public.affiliate_recruitment_rewards r
    WHERE r.recruiter_affiliate_id=v_affiliate_id AND r.status IN ('disponivel','solicitada')
    ORDER BY r.created_at,r.id
    FOR UPDATE OF r
  LOOP
    EXIT WHEN v_remaining<=0;
    IF v_source.remaining<=0 THEN CONTINUE; END IF;
    v_piece:=LEAST(v_remaining,v_source.remaining);
    INSERT INTO public.affiliate_payout_allocations(payout_request_id,recruitment_reward_id,amount_kz,status)
    VALUES(v_request_id,v_source.id,v_piece,'reserved');
    UPDATE public.affiliate_recruitment_rewards r
    SET status=CASE WHEN COALESCE((
      SELECT sum(a.amount_kz) FROM public.affiliate_payout_allocations a
      WHERE a.recruitment_reward_id=r.id AND a.status IN ('reserved','paid')
    ),0)>=r.reward_amount_kz THEN 'solicitada' ELSE r.status END,
    payout_request_id=CASE WHEN COALESCE((
      SELECT sum(a.amount_kz) FROM public.affiliate_payout_allocations a
      WHERE a.recruitment_reward_id=r.id AND a.status IN ('reserved','paid')
    ),0)>=r.reward_amount_kz THEN v_request_id ELSE r.payout_request_id END
    WHERE r.id=v_source.id;
    v_remaining:=v_remaining-v_piece;
  END LOOP;

  IF v_remaining>0 THEN RAISE EXCEPTION 'Não foi possível reservar o saldo integral; pedido cancelado.'; END IF;
  INSERT INTO public.affiliate_payout_status_history(payout_request_id,old_status,new_status,note,changed_by)
  VALUES(v_request_id,NULL,'em_analise','Pedido criado e saldo reservado.',auth.uid());
  RETURN v_request_id;
END $$;
REVOKE ALL ON FUNCTION public.request_affiliate_payout(numeric,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_affiliate_payout(numeric,uuid) TO authenticated;

-- Exact daily-usage figure for the signed-in affiliate; unlike a paginated
-- history query, this always includes every qualifying request made today.
CREATE OR REPLACE FUNCTION public.get_affiliate_daily_payout_usage()
RETURNS numeric
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $
DECLARE
  v_affiliate_id uuid;
  v_day_start timestamptz;
  v_day_end timestamptz;
  v_total numeric(14,2);
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sessão inválida.'; END IF;
  SELECT id INTO v_affiliate_id
  FROM public.affiliates
  WHERE user_id=auth.uid() AND affiliate_type='user'
  LIMIT 1;
  IF v_affiliate_id IS NULL THEN RETURN 0; END IF;

  v_day_start := date_trunc('day',now() AT TIME ZONE 'Africa/Luanda') AT TIME ZONE 'Africa/Luanda';
  v_day_end := v_day_start + interval '1 day';
  SELECT COALESCE(sum(amount_kz),0) INTO v_total
  FROM public.affiliate_payout_requests
  WHERE affiliate_id=v_affiliate_id
    AND requested_at>=v_day_start AND requested_at<v_day_end
    AND status NOT IN ('rejeitado','cancelado');
  RETURN v_total;
END $;
REVOKE ALL ON FUNCTION public.get_affiliate_daily_payout_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_affiliate_daily_payout_usage() TO authenticated;

-- Admin-only payout processing. Rejection/cancellation releases allocations; payment
-- finalizes them. The source commission/reward is never deleted or overwritten financially.
DROP FUNCTION IF EXISTS public.review_affiliate_payout(uuid,text,text);
CREATE OR REPLACE FUNCTION public.review_affiliate_payout(
  _request_id uuid,
  _decision text,
  _admin_note text DEFAULT '',
  _payment_date date DEFAULT NULL,
  _payment_reference text DEFAULT '',
  _payment_observation text DEFAULT ''
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE
  v_request public.affiliate_payout_requests%ROWTYPE;
  v_old_status text;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Apenas a administração pode rever levantamentos.'; END IF;
  IF _decision NOT IN ('em_processamento','pago','rejeitado','cancelado') THEN RAISE EXCEPTION 'Estado de levantamento inválido.'; END IF;
  SELECT * INTO v_request FROM public.affiliate_payout_requests WHERE id=_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido de levantamento não encontrado.'; END IF;
  v_old_status:=v_request.status;
  IF v_old_status IN ('pago','rejeitado','cancelado') THEN RAISE EXCEPTION 'Este pedido já foi concluído.'; END IF;

  IF _decision='em_processamento' AND v_old_status<>'em_analise' THEN
    RAISE EXCEPTION 'Só pedidos pendentes podem passar a processamento.';
  END IF;

  UPDATE public.affiliate_payout_requests SET
    status=_decision,
    admin_note=CASE WHEN _admin_note<>'' THEN _admin_note ELSE admin_note END,
    payment_date=CASE WHEN _decision='pago' THEN COALESCE(_payment_date,CURRENT_DATE) ELSE payment_date END,
    payment_reference=CASE WHEN _decision='pago' THEN COALESCE(_payment_reference,'') ELSE payment_reference END,
    payment_observation=CASE WHEN _decision='pago' THEN COALESCE(_payment_observation,'') ELSE payment_observation END,
    reviewed_at=CASE WHEN _decision IN ('pago','rejeitado','cancelado') THEN now() ELSE reviewed_at END,
    reviewed_by=auth.uid()
  WHERE id=_request_id;

  IF _decision='pago' THEN
    UPDATE public.affiliate_payout_allocations SET status='paid'
    WHERE payout_request_id=_request_id AND status='reserved';
  ELSIF _decision IN ('rejeitado','cancelado') THEN
    UPDATE public.affiliate_payout_allocations SET status='released'
    WHERE payout_request_id=_request_id AND status='reserved';
  END IF;

  -- Recalculate source states from the complete allocation ledger.
  UPDATE public.affiliate_commissions c SET
    status=CASE
      WHEN COALESCE((SELECT sum(a.amount_kz) FROM public.affiliate_payout_allocations a WHERE a.commission_id=c.id AND a.status='paid'),0)>=c.amount_kz THEN 'paga'
      WHEN COALESCE((SELECT sum(a.amount_kz) FROM public.affiliate_payout_allocations a WHERE a.commission_id=c.id AND a.status='reserved'),0)>0 THEN 'solicitada'
      ELSE 'disponivel' END,
    payout_request_id=(SELECT a.payout_request_id FROM public.affiliate_payout_allocations a WHERE a.commission_id=c.id AND a.status='reserved' ORDER BY a.created_at DESC LIMIT 1),
    paid_at=CASE WHEN COALESCE((SELECT sum(a.amount_kz) FROM public.affiliate_payout_allocations a WHERE a.commission_id=c.id AND a.status='paid'),0)>=c.amount_kz THEN COALESCE(c.paid_at,now()) ELSE NULL END
  WHERE c.id IN (SELECT commission_id FROM public.affiliate_payout_allocations WHERE payout_request_id=_request_id AND commission_id IS NOT NULL);

  UPDATE public.affiliate_recruitment_rewards r SET
    status=CASE
      WHEN COALESCE((SELECT sum(a.amount_kz) FROM public.affiliate_payout_allocations a WHERE a.recruitment_reward_id=r.id AND a.status='paid'),0)>=r.reward_amount_kz THEN 'paga'
      WHEN COALESCE((SELECT sum(a.amount_kz) FROM public.affiliate_payout_allocations a WHERE a.recruitment_reward_id=r.id AND a.status='reserved'),0)>0 THEN 'solicitada'
      ELSE 'disponivel' END,
    payout_request_id=(SELECT a.payout_request_id FROM public.affiliate_payout_allocations a WHERE a.recruitment_reward_id=r.id AND a.status='reserved' ORDER BY a.created_at DESC LIMIT 1),
    paid_at=CASE WHEN COALESCE((SELECT sum(a.amount_kz) FROM public.affiliate_payout_allocations a WHERE a.recruitment_reward_id=r.id AND a.status='paid'),0)>=r.reward_amount_kz THEN COALESCE(r.paid_at,now()) ELSE NULL END
  WHERE r.id IN (SELECT recruitment_reward_id FROM public.affiliate_payout_allocations WHERE payout_request_id=_request_id AND recruitment_reward_id IS NOT NULL);

  INSERT INTO public.affiliate_payout_status_history(payout_request_id,old_status,new_status,note,changed_by)
  VALUES(_request_id,v_old_status,_decision,COALESCE(_admin_note,_payment_observation,''),auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.capture_affiliate_recruitment_attribution() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_affiliate_recruitment_reward() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.review_affiliate_payout(uuid,text,text,date,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_affiliate_payout(uuid,text,text,date,text,text) TO authenticated;

-- Admin-only status change with reason/history. No balances or historical transactions are deleted.
CREATE OR REPLACE FUNCTION public.set_affiliate_status(_affiliate_id uuid,_status text,_reason text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_affiliate public.affiliates%ROWTYPE;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Apenas a administração pode alterar o estado de afiliados.'; END IF;
  IF _status NOT IN ('active','suspended') THEN RAISE EXCEPTION 'Estado de afiliado inválido.'; END IF;
  SELECT * INTO v_affiliate FROM public.affiliates WHERE id=_affiliate_id AND affiliate_type='user' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Afiliado não encontrado.'; END IF;
  IF v_affiliate.status=_status THEN RETURN; END IF;
  UPDATE public.affiliates SET status=_status,block_reason=CASE WHEN _status='suspended' THEN trim(COALESCE(_reason,'')) ELSE NULL END,updated_at=now()
  WHERE id=_affiliate_id;
  INSERT INTO public.affiliate_status_history(affiliate_id,old_status,new_status,reason,changed_by)
  VALUES(_affiliate_id,v_affiliate.status,_status,trim(COALESCE(_reason,'')),auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.set_affiliate_status(uuid,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_affiliate_status(uuid,text,text) TO authenticated;

-- Admin-only settings update.
CREATE OR REPLACE FUNCTION public.save_affiliate_program_settings(
  _minimum numeric,_daily_limit numeric,_reward_percent numeric,_reward_months integer
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Apenas a administração pode alterar as regras do programa.'; END IF;
  IF _minimum<0 OR _daily_limit<=0 OR _reward_percent<0 OR _reward_percent>100 OR _reward_months<1 OR _reward_months>36 THEN
    RAISE EXCEPTION 'Valores de configuração inválidos.';
  END IF;
  UPDATE public.affiliate_program_settings SET minimum_payout_kz=_minimum,daily_payout_limit_kz=_daily_limit,
    referral_reward_percent=_reward_percent,referral_reward_months=_reward_months,updated_at=now(),updated_by=auth.uid()
  WHERE id=true;
END $$;
REVOKE ALL ON FUNCTION public.save_affiliate_program_settings(numeric,numeric,numeric,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_affiliate_program_settings(numeric,numeric,numeric,integer) TO authenticated;

NOTIFY pgrst,'reload schema';
COMMIT;
