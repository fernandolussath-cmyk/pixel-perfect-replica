-- Partial affiliate withdrawals with transactional reservation and configurable limits.
BEGIN;

CREATE TABLE IF NOT EXISTS public.affiliate_program_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  minimum_payout_kz numeric(14,2) NOT NULL DEFAULT 5000 CHECK (minimum_payout_kz >= 0),
  daily_payout_limit_kz numeric(14,2) NOT NULL DEFAULT 25000 CHECK (daily_payout_limit_kz >= 0),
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

CREATE OR REPLACE FUNCTION public.request_affiliate_payout(_amount numeric)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public
AS $$
DECLARE
  v_affiliate_id uuid;
  v_available numeric(14,2);
  v_daily_used numeric(14,2);
  v_minimum numeric(14,2);
  v_limit numeric(14,2);
  v_request_id uuid;
BEGIN
  IF _amount IS NULL OR _amount <= 0 THEN RAISE EXCEPTION 'Introduz um valor válido.'; END IF;
  SELECT id INTO v_affiliate_id FROM public.affiliates
   WHERE user_id=auth.uid() AND status='active' AND affiliate_type='user' FOR UPDATE;
  IF v_affiliate_id IS NULL THEN RAISE EXCEPTION 'Conta de afiliado activa não encontrada.'; END IF;

  SELECT minimum_payout_kz,daily_payout_limit_kz INTO v_minimum,v_limit
    FROM public.affiliate_program_settings WHERE id=true;
  SELECT COALESCE(sum(amount_kz),0) INTO v_daily_used
    FROM public.affiliate_payout_requests
    WHERE affiliate_id=v_affiliate_id AND status='em_analise'
      AND requested_at >= date_trunc('day',now()) AND requested_at < date_trunc('day',now())+interval '1 day';
  IF _amount < v_minimum THEN RAISE EXCEPTION 'O levantamento mínimo é % Kz.',v_minimum; END IF;
  IF v_daily_used + _amount > v_limit THEN RAISE EXCEPTION 'Limite diário excedido. Já solicitaste % Kz hoje; o limite é % Kz.',v_daily_used,v_limit; END IF;

  SELECT COALESCE(sum(amount_kz),0) INTO v_available
    FROM public.affiliate_commissions WHERE affiliate_id=v_affiliate_id AND status='disponivel';
  IF _amount > v_available THEN RAISE EXCEPTION 'Saldo disponível insuficiente.'; END IF;

  INSERT INTO public.affiliate_payout_requests(affiliate_id,amount_kz,status)
    VALUES(v_affiliate_id,_amount,'em_analise') RETURNING id INTO v_request_id;

  -- Reserve exact commission rows, partially splitting a row if needed.
  WITH candidates AS (
    SELECT id,amount_kz FROM public.affiliate_commissions
    WHERE affiliate_id=v_affiliate_id AND status='disponivel'
    ORDER BY created_at,id FOR UPDATE
  ), allocation AS (
    SELECT id,amount_kz, sum(amount_kz) OVER (ORDER BY created_at,id) AS running
    FROM public.affiliate_commissions WHERE affiliate_id=v_affiliate_id AND status='disponivel'
  )
  SELECT COALESCE(sum(amount_kz),0) INTO v_available FROM candidates;

  -- Allocation uses deterministic oldest-first reservations; split commission entries
  -- only where the requested amount crosses the row boundary.
  DECLARE
    v_remaining numeric(14,2) := _amount;
    v_row record;
    v_piece numeric(14,2);
  BEGIN
    FOR v_row IN SELECT id,amount_kz FROM public.affiliate_commissions
      WHERE affiliate_id=v_affiliate_id AND status='disponivel' ORDER BY created_at,id FOR UPDATE
    LOOP
      EXIT WHEN v_remaining<=0;
      v_piece := LEAST(v_row.amount_kz,v_remaining);
      IF v_piece = v_row.amount_kz THEN
        UPDATE public.affiliate_commissions SET status='solicitada',payout_request_id=v_request_id WHERE id=v_row.id;
      ELSE
        -- Keep the original balance available and create a reserved split record.
        UPDATE public.affiliate_commissions SET amount_kz=amount_kz-v_piece WHERE id=v_row.id;
        INSERT INTO public.affiliate_commissions(
          affiliate_id,reservation_id,sale_id,product_id,product_name_snapshot,quantity,
          base_amount_kz,percent,amount_kz,status,payout_request_id,created_at,delivered_at
        )
        SELECT affiliate_id,reservation_id,sale_id,product_id,product_name_snapshot,quantity,
          base_amount_kz,percent,v_piece,'solicitada',v_request_id,created_at,delivered_at
        FROM public.affiliate_commissions WHERE id=v_row.id;
      END IF;
      v_remaining:=v_remaining-v_piece;
    END LOOP;
    IF v_remaining>0 THEN RAISE EXCEPTION 'Falha ao reservar saldo; operação cancelada.'; END IF;
  END;
  RETURN v_request_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.review_affiliate_payout(
  _request_id uuid,_decision text,_admin_note text DEFAULT '',_payment_date date DEFAULT NULL,
  _payment_reference text DEFAULT NULL,_admin_observation text DEFAULT NULL
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_request public.affiliate_payout_requests%ROWTYPE;
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Apenas a administração pode rever levantamentos.'; END IF;
  IF _decision NOT IN ('pago','rejeitado') THEN RAISE EXCEPTION 'Decisão inválida.'; END IF;
  SELECT * INTO v_request FROM public.affiliate_payout_requests WHERE id=_request_id FOR UPDATE;
  IF NOT FOUND OR v_request.status<>'em_analise' THEN RAISE EXCEPTION 'Pedido inexistente ou já revisto.'; END IF;
  UPDATE public.affiliate_payout_requests SET status=_decision,admin_note=trim(COALESCE(_admin_note,'')),
    reviewed_at=now(),reviewed_by=auth.uid() WHERE id=_request_id;
  IF _decision='pago' THEN
    UPDATE public.affiliate_commissions SET status='paga',paid_at=COALESCE(_payment_date::timestamptz,now())
      WHERE payout_request_id=_request_id AND status='solicitada';
  ELSE
    UPDATE public.affiliate_commissions SET status='disponivel',payout_request_id=NULL
      WHERE payout_request_id=_request_id AND status='solicitada';
  END IF;
END $$;

GRANT EXECUTE ON FUNCTION public.request_affiliate_payout(numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.review_affiliate_payout(uuid,text,text,date,text,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
