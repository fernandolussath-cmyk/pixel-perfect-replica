-- Make privileged server-side RPC calls carry the already authenticated user/admin id.
-- Functions are executable by service_role only; application server functions verify roles first.
BEGIN;

-- Restore paid membership dates for existing affiliates from already-approved requests.
-- This does not create payments or alter historical commissions.
WITH latest_approved AS (
  SELECT DISTINCT ON (metadata->>'user_id')
    (metadata->>'user_id')::uuid AS user_id,
    NULLIF(metadata->>'subscription_started_at','')::timestamptz AS started_at,
    NULLIF(metadata->>'subscription_expires_at','')::timestamptz AS expires_at,
    NULLIF(metadata->>'approved_months','')::integer AS months
  FROM public.notifications
  WHERE type='affiliate_subscription_request'
    AND metadata->>'status'='approved'
    AND NULLIF(metadata->>'user_id','') IS NOT NULL
    AND NULLIF(metadata->>'subscription_expires_at','') IS NOT NULL
  ORDER BY metadata->>'user_id',created_at DESC
)
UPDATE public.affiliates a
SET subscription_started_at=COALESCE(a.subscription_started_at,la.started_at),
    subscription_expires_at=COALESCE(a.subscription_expires_at,la.expires_at),
    subscription_months=COALESCE(a.subscription_months,la.months)
FROM latest_approved la
WHERE a.user_id=la.user_id
  AND a.affiliate_type='user'
  AND (a.subscription_expires_at IS NULL OR a.subscription_started_at IS NULL);

DROP FUNCTION IF EXISTS public.request_affiliate_payout(numeric,uuid);
DROP FUNCTION IF EXISTS public.review_affiliate_payout(uuid,text,text,date,text,text);
DROP FUNCTION IF EXISTS public.set_affiliate_status(uuid,text,text);
DROP FUNCTION IF EXISTS public.save_affiliate_program_settings(numeric,numeric,numeric,integer);

CREATE OR REPLACE FUNCTION public.request_affiliate_payout(
  _user_id uuid,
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
  IF _user_id IS NULL THEN RAISE EXCEPTION 'Sessão inválida.'; END IF;
  IF _amount IS NULL OR _amount<=0 THEN RAISE EXCEPTION 'Introduz um valor válido.'; END IF;

  SELECT id INTO v_affiliate_id FROM public.affiliates
  WHERE user_id=_user_id AND affiliate_type='user' AND status='active'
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
  VALUES(v_request_id,NULL,'em_analise','Pedido criado e saldo reservado.',_user_id);
  RETURN v_request_id;
END $$;
REVOKE ALL ON FUNCTION public.request_affiliate_payout(uuid,numeric,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.request_affiliate_payout(uuid,numeric,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.review_affiliate_payout(
  _request_id uuid,
  _admin_id uuid,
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
  IF NOT public.has_role(_admin_id,'admin') THEN RAISE EXCEPTION 'Apenas a administração pode rever levantamentos.'; END IF;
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
    reviewed_by=_admin_id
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
  VALUES(_request_id,v_old_status,_decision,COALESCE(_admin_note,_payment_observation,''),_admin_id);
END $$;
REVOKE ALL ON FUNCTION public.review_affiliate_payout(uuid,uuid,text,text,date,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.review_affiliate_payout(uuid,text,text,date,text,text,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.set_affiliate_status(_affiliate_id uuid,_status text,_admin_id uuid,_reason text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_affiliate public.affiliates%ROWTYPE;
BEGIN
  IF NOT public.has_role(_admin_id,'admin') THEN RAISE EXCEPTION 'Apenas a administração pode alterar o estado de afiliados.'; END IF;
  IF _status NOT IN ('active','suspended') THEN RAISE EXCEPTION 'Estado de afiliado inválido.'; END IF;
  SELECT * INTO v_affiliate FROM public.affiliates WHERE id=_affiliate_id AND affiliate_type='user' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Afiliado não encontrado.'; END IF;
  IF v_affiliate.status=_status THEN RETURN; END IF;
  UPDATE public.affiliates SET status=_status,block_reason=CASE WHEN _status='suspended' THEN trim(COALESCE(_reason,'')) ELSE NULL END,updated_at=now()
  WHERE id=_affiliate_id;
  INSERT INTO public.affiliate_status_history(affiliate_id,old_status,new_status,reason,changed_by)
  VALUES(_affiliate_id,v_affiliate.status,_status,trim(COALESCE(_reason,'')),_admin_id);
END $$;
REVOKE ALL ON FUNCTION public.set_affiliate_status(uuid,text,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_affiliate_status(uuid,text,text,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.save_affiliate_program_settings(
  _minimum numeric,_daily_limit numeric,_reward_percent numeric,_reward_months integer,
  _admin_id uuid
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT public.has_role(_admin_id,'admin') THEN RAISE EXCEPTION 'Apenas a administração pode alterar as regras do programa.'; END IF;
  IF _minimum<0 OR _daily_limit<=0 OR _reward_percent<0 OR _reward_percent>100 OR _reward_months<1 OR _reward_months>36 THEN
    RAISE EXCEPTION 'Valores de configuração inválidos.';
  END IF;
  UPDATE public.affiliate_program_settings SET minimum_payout_kz=_minimum,daily_payout_limit_kz=_daily_limit,
    referral_reward_percent=_reward_percent,referral_reward_months=_reward_months,updated_at=now(),updated_by=_admin_id
  WHERE id=true;
END $$;
REVOKE ALL ON FUNCTION public.save_affiliate_program_settings(numeric,numeric,numeric,integer,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_affiliate_program_settings(numeric,numeric,numeric,integer,uuid) TO service_role;

NOTIFY pgrst,'reload schema';
COMMIT;
