-- Enforce paid membership at the transaction boundary and restore dates
-- for legacy affiliates whose admin-approved payment request already exists.
BEGIN;
WITH latest_approved AS (
  SELECT DISTINCT ON (metadata->>'user_id')
    (metadata->>'user_id')::uuid AS user_id,
    NULLIF(metadata->>'subscription_started_at','')::timestamptz AS started_at,
    NULLIF(metadata->>'subscription_expires_at','')::timestamptz AS expires_at,
    NULLIF(metadata->>'approved_months','')::integer AS months
  FROM public.notifications
  WHERE type='affiliate_subscription_request'
    AND metadata->>'status'='approved'
    AND COALESCE(metadata->>'user_id','') ~* '^[0-9a-f-]{36}$'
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

CREATE OR REPLACE FUNCTION public.reserve_product_with_affiliate(
  _product_id uuid,
  _buyer_name text,
  _buyer_phone text,
  _buyer_address text,
  _public_landmarks text,
  _payment_method text,
  _quantity integer,
  _buyer_municipality text,
  _buyer_province text,
  _affiliate_code text DEFAULT NULL
)
RETURNS TABLE(reservation_id uuid, expires_at timestamptz, remaining_quantity integer, unit_price numeric, delivery_fee numeric, delivery_included boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_result record;
  v_affiliate_id uuid;
  v_percent numeric(5,2);
  v_code text := upper(trim(COALESCE(_affiliate_code, '')));
BEGIN
  FOR v_result IN
    SELECT * FROM public.reserve_product(
      _product_id, _buyer_name, _buyer_phone, _buyer_address, _public_landmarks,
      _payment_method, _quantity, _buyer_municipality, _buyer_province
    )
  LOOP
    IF v_code <> '' THEN
      SELECT a.id, p.affiliate_commission_percent
        INTO v_affiliate_id, v_percent
      FROM public.affiliates a
      JOIN public.products p ON p.id = _product_id
      WHERE upper(a.code) = v_code
        AND a.status = 'active'
        AND (a.affiliate_type = 'platform' OR a.subscription_expires_at > now())
        AND p.affiliate_enabled = true
        AND p.affiliate_commission_percent > 0
      LIMIT 1;

      IF v_affiliate_id IS NOT NULL THEN
        UPDATE public.product_reservations
        SET affiliate_id = v_affiliate_id,
            affiliate_code_snapshot = v_code,
            affiliate_commission_percent_snapshot = v_percent
        WHERE id = v_result.reservation_id;
      END IF;
    END IF;
    reservation_id := v_result.reservation_id;
    expires_at := v_result.expires_at;
    remaining_quantity := v_result.remaining_quantity;
    unit_price := v_result.unit_price;
    delivery_fee := v_result.delivery_fee;
    delivery_included := v_result.delivery_included;
    RETURN NEXT;
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.reserve_product_cart_with_affiliates(
  _items jsonb,
  _buyer_name text,
  _buyer_phone text,
  _buyer_address text,
  _public_landmarks text,
  _buyer_municipality text,
  _buyer_province text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_result jsonb;
  v_row jsonb;
  v_code text;
  v_affiliate_id uuid;
  v_percent numeric(5,2);
BEGIN
  v_result := public.reserve_product_cart(
    _items, _buyer_name, _buyer_phone, _buyer_address, _public_landmarks,
    _buyer_municipality, _buyer_province
  );

  FOR v_row IN SELECT value FROM jsonb_array_elements(v_result)
  LOOP
    SELECT upper(trim(COALESCE(item.value->>'affiliateCode', '')))
      INTO v_code
    FROM jsonb_array_elements(_items) AS item(value)
    WHERE item.value->>'productId' = v_row->>'product_id'
    LIMIT 1;

    IF COALESCE(v_code, '') <> '' THEN
      SELECT a.id, p.affiliate_commission_percent
        INTO v_affiliate_id, v_percent
      FROM public.affiliates a
      JOIN public.products p ON p.id = (v_row->>'product_id')::uuid
      WHERE upper(a.code) = v_code
        AND a.status = 'active'
        AND (a.affiliate_type = 'platform' OR a.subscription_expires_at > now())
        AND p.affiliate_enabled = true
        AND p.affiliate_commission_percent > 0
      LIMIT 1;

      IF v_affiliate_id IS NOT NULL THEN
        UPDATE public.product_reservations
        SET affiliate_id = v_affiliate_id,
            affiliate_code_snapshot = v_code,
            affiliate_commission_percent_snapshot = v_percent
        WHERE id = (v_row->>'reservation_id')::uuid;
      END IF;
    END IF;
    v_affiliate_id := NULL;
    v_percent := NULL;
  END LOOP;

  RETURN v_result;
END;
$$;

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
  -- Historical eligible balances remain withdrawable after expiry or an admin block.
  WHERE user_id=auth.uid() AND affiliate_type='user'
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

GRANT EXECUTE ON FUNCTION public.request_affiliate_payout(numeric,uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
