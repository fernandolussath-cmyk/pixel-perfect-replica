BEGIN;
ALTER TABLE public.mototaxi_drivers ADD COLUMN IF NOT EXISTS vehicle_type text NOT NULL DEFAULT 'moto';
ALTER TABLE public.mototaxi_drivers DROP CONSTRAINT IF EXISTS mototaxi_drivers_vehicle_type_check;
ALTER TABLE public.mototaxi_drivers ADD CONSTRAINT mototaxi_drivers_vehicle_type_check CHECK (vehicle_type IN ('moto','carro'));

ALTER TABLE public.mototaxi_ride_requests
  ADD COLUMN IF NOT EXISTS vehicle_type text NOT NULL DEFAULT 'moto',
  ADD COLUMN IF NOT EXISTS price_mode text NOT NULL DEFAULT 'automatic',
  ADD COLUMN IF NOT EXISTS driver_proposed_fare_kz integer;
ALTER TABLE public.mototaxi_ride_requests DROP CONSTRAINT IF EXISTS mototaxi_ride_requests_vehicle_type_check;
ALTER TABLE public.mototaxi_ride_requests ADD CONSTRAINT mototaxi_ride_requests_vehicle_type_check CHECK (vehicle_type IN ('moto','carro'));
ALTER TABLE public.mototaxi_ride_requests DROP CONSTRAINT IF EXISTS mototaxi_ride_requests_price_mode_check;
ALTER TABLE public.mototaxi_ride_requests ADD CONSTRAINT mototaxi_ride_requests_price_mode_check CHECK (price_mode IN ('automatic','driver_proposal'));
ALTER TABLE public.mototaxi_ride_requests DROP CONSTRAINT IF EXISTS mototaxi_ride_requests_driver_proposed_fare_check;
ALTER TABLE public.mototaxi_ride_requests ADD CONSTRAINT mototaxi_ride_requests_driver_proposed_fare_check CHECK (driver_proposed_fare_kz IS NULL OR driver_proposed_fare_kz >= 100);
ALTER TABLE public.mototaxi_ride_requests DROP CONSTRAINT IF EXISTS mototaxi_ride_requests_status_check;
ALTER TABLE public.mototaxi_ride_requests ADD CONSTRAINT mototaxi_ride_requests_status_check CHECK (status IN ('pendente','aguarda_proposta','proposta_enviada','aceite','recusado','expirado','cancelado','a_caminho','chegou_passageiro','em_viagem','concluida'));

CREATE OR REPLACE FUNCTION public.require_transport_vehicle_reapproval()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $function$
BEGIN
  IF NEW.vehicle_type IS DISTINCT FROM OLD.vehicle_type THEN
    NEW.approval_status := 'em_analise'; NEW.is_available := false;
    NEW.test_drive_status := 'pendente'; NEW.documents_status := 'pendente';
  END IF;
  RETURN NEW;
END; $function$;
DROP TRIGGER IF EXISTS require_transport_vehicle_reapproval ON public.mototaxi_drivers;
CREATE TRIGGER require_transport_vehicle_reapproval BEFORE UPDATE OF vehicle_type ON public.mototaxi_drivers
FOR EACH ROW EXECUTE FUNCTION public.require_transport_vehicle_reapproval();

CREATE OR REPLACE FUNCTION public.accept_mototaxi_ride_request(p_request_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $function$
DECLARE
  v_driver public.mototaxi_drivers%ROWTYPE;
  v_request public.mototaxi_ride_requests%ROWTYPE;
  v_now timestamptz := clock_timestamp();
  v_events jsonb;
BEGIN
  SELECT d.* INTO v_driver FROM public.mototaxi_drivers AS d WHERE d.user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Perfil de motorista não encontrado.'; END IF;
  IF v_driver.approval_status <> 'aprovado' THEN RAISE EXCEPTION 'Apenas um motorista aprovado pode aceitar viagens.'; END IF;
  SELECT r.* INTO v_request FROM public.mototaxi_ride_requests AS r WHERE r.id = p_request_id AND r.driver_id = v_driver.id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Pedido não encontrado ou não pertence à tua conta.'; END IF;
  IF v_request.status <> 'pendente' THEN RAISE EXCEPTION 'Este pedido já foi respondido.'; END IF;
  v_events := COALESCE(v_request.trip_events, '[]'::jsonb);
  IF v_request.expires_at <= v_now THEN
    UPDATE public.mototaxi_ride_requests SET status = 'expirado', responded_at = v_now,
      trip_events = v_events || jsonb_build_array(jsonb_build_object('status','expirado','at',v_now,'label','Pedido expirou antes da resposta'))
    WHERE id = v_request.id AND status = 'pendente';
    RETURN jsonb_build_object('ok', false, 'error', 'Este pedido já expirou. Atualiza a lista de viagens.');
  END IF;
  IF NOT v_driver.is_available THEN RAISE EXCEPTION 'Já não estás disponível para aceitar outra viagem.'; END IF;
  IF EXISTS (SELECT 1 FROM public.mototaxi_ride_requests AS active WHERE active.driver_id = v_driver.id AND active.status IN ('aceite','a_caminho','chegou_passageiro','em_viagem')) THEN
    RAISE EXCEPTION 'Já tens uma viagem ativa. Termina-a antes de aceitar outro pedido.';
  END IF;
  UPDATE public.mototaxi_drivers SET is_available = false WHERE id = v_driver.id;
  UPDATE public.mototaxi_ride_requests SET status = 'aceite', responded_at = v_now, accepted_at = v_now,
    trip_events = v_events || jsonb_build_array(jsonb_build_object('status','aceite','at',v_now,'label','Viagem aceite pelo motorista'))
    WHERE id = v_request.id AND status = 'pendente';
  UPDATE public.mototaxi_ride_requests AS pending SET status = 'expirado', responded_at = v_now,
    trip_events = COALESCE(pending.trip_events, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('status','expirado','at',v_now,'label','Pedido encerrado porque o motorista aceitou outra viagem'))
    WHERE pending.driver_id = v_driver.id AND pending.status IN ('pendente','aguarda_proposta','proposta_enviada') AND pending.id <> v_request.id;
  RETURN jsonb_build_object('ok', true, 'status', 'aceite', 'request_id', v_request.id);
END; $function$;
REVOKE ALL ON FUNCTION public.accept_mototaxi_ride_request(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_mototaxi_ride_request(uuid, uuid) TO service_role;
CREATE INDEX IF NOT EXISTS mototaxi_ride_requests_vehicle_active_idx ON public.mototaxi_ride_requests (vehicle_type, status, created_at DESC);

-- When the passenger accepts a proposed fare, atomically confirm the trip.
-- Lock order is driver then ride, matching accept_mototaxi_ride_request.
CREATE OR REPLACE FUNCTION public.respond_mototaxi_fare_proposal(
  p_request_id uuid,
  p_passenger_user_id uuid,
  p_passenger_token uuid,
  p_accept boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_driver_id uuid;
  v_driver public.mototaxi_drivers%ROWTYPE;
  v_request public.mototaxi_ride_requests%ROWTYPE;
  v_now timestamptz := clock_timestamp();
  v_events jsonb;
  v_fare integer;
BEGIN
  SELECT r.driver_id INTO v_driver_id
    FROM public.mototaxi_ride_requests AS r
   WHERE r.id = p_request_id
     AND r.passenger_token = p_passenger_token
     AND r.passenger_user_id = p_passenger_user_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Não foi possível validar este pedido de viagem.');
  END IF;

  SELECT d.* INTO v_driver
    FROM public.mototaxi_drivers AS d
   WHERE d.id = v_driver_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'O motorista já não está disponível. Escolhe outro motorista.');
  END IF;

  SELECT r.* INTO v_request
    FROM public.mototaxi_ride_requests AS r
   WHERE r.id = p_request_id
     AND r.passenger_token = p_passenger_token
     AND r.passenger_user_id = p_passenger_user_id
   FOR UPDATE;
  IF NOT FOUND OR v_request.status <> 'proposta_enviada' OR v_request.driver_proposed_fare_kz IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Já não existe uma proposta de preço pendente. Atualiza o pedido e escolhe outro motorista, se necessário.');
  END IF;

  v_events := COALESCE(v_request.trip_events, '[]'::jsonb);
  IF v_request.expires_at <= v_now THEN
    UPDATE public.mototaxi_ride_requests
       SET status = 'expirado',
           responded_at = v_now,
           trip_events = v_events || jsonb_build_array(jsonb_build_object(
             'status', 'expirado', 'at', v_now, 'label', 'A proposta de preço expirou sem resposta'
           ))
     WHERE id = v_request.id AND status = 'proposta_enviada';
    RETURN jsonb_build_object('ok', false, 'error', 'A proposta expirou. Escolhe outro motorista.');
  END IF;

  v_fare := v_request.driver_proposed_fare_kz;
  IF NOT p_accept THEN
    UPDATE public.mototaxi_ride_requests
       SET status = 'recusado',
           responded_at = v_now,
           trip_events = v_events || jsonb_build_array(jsonb_build_object(
             'status', 'recusado',
             'at', v_now,
             'label', 'Passageiro recusou a proposta de ' || v_fare::text || ' Kz'
           ))
     WHERE id = v_request.id AND status = 'proposta_enviada';
    RETURN jsonb_build_object('ok', true, 'accepted', false, 'fareKz', null);
  END IF;

  IF v_driver.approval_status <> 'aprovado'
     OR NOT v_driver.is_available
     OR EXISTS (
       SELECT 1 FROM public.mototaxi_ride_requests AS active
        WHERE active.driver_id = v_driver.id
          AND active.status IN ('aceite', 'a_caminho', 'chegou_passageiro', 'em_viagem')
     ) THEN
    UPDATE public.mototaxi_ride_requests
       SET status = 'expirado',
           responded_at = v_now,
           trip_events = v_events || jsonb_build_array(jsonb_build_object(
             'status', 'expirado',
             'at', v_now,
             'label', 'Motorista ficou indisponível antes da aceitação da proposta'
           ))
     WHERE id = v_request.id AND status = 'proposta_enviada';
    RETURN jsonb_build_object('ok', false, 'error', 'Este motorista já não está disponível. Escolhe outro motorista.');
  END IF;

  UPDATE public.mototaxi_drivers SET is_available = false WHERE id = v_driver.id;

  UPDATE public.mototaxi_ride_requests
     SET status = 'aceite',
         fare_estimate_kz = v_fare,
         estimated_distance_m = NULL,
         commission_rate_pct = 5,
         commission_amount_kz = round(v_fare * 0.05),
         accepted_at = v_now,
         responded_at = v_now,
         trip_events = v_events || jsonb_build_array(jsonb_build_object(
           'status', 'aceite',
           'at', v_now,
           'label', 'Passageiro aceitou a proposta de ' || v_fare::text || ' Kz; viagem confirmada'
         ))
   WHERE id = v_request.id AND status = 'proposta_enviada';

  UPDATE public.mototaxi_ride_requests AS pending
     SET status = 'expirado',
         responded_at = v_now,
         trip_events = COALESCE(pending.trip_events, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
           'status', 'expirado',
           'at', v_now,
           'label', 'Pedido encerrado porque o motorista confirmou outra viagem'
         ))
   WHERE pending.driver_id = v_driver.id
     AND pending.status IN ('pendente', 'aguarda_proposta', 'proposta_enviada')
     AND pending.id <> v_request.id;

  RETURN jsonb_build_object('ok', true, 'accepted', true, 'fareKz', v_fare);
END;
$function$;

REVOKE ALL ON FUNCTION public.respond_mototaxi_fare_proposal(uuid, uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.respond_mototaxi_fare_proposal(uuid, uuid, uuid, boolean) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;