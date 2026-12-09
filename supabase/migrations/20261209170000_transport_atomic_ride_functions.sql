-- Atomic operations used by the isolated transport service.
CREATE OR REPLACE FUNCTION transport.set_mototaxi_driver_availability(p_user_id uuid, p_available boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = transport, pg_temp
AS $$
DECLARE v_driver transport.drivers%ROWTYPE;
BEGIN
  SELECT * INTO v_driver FROM transport.drivers WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'Perfil de motorista não encontrado.'); END IF;
  IF p_available AND v_driver.approval_status <> 'aprovado' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Apenas motoristas aprovados podem ficar disponíveis.');
  END IF;
  IF p_available AND EXISTS (
    SELECT 1 FROM transport.ride_requests
    WHERE driver_id = v_driver.id AND status IN ('aceite','a_caminho','chegou_passageiro','em_viagem')
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Conclui a viagem activa antes de ficares disponível.');
  END IF;
  UPDATE transport.drivers SET is_available = p_available, updated_at = now() WHERE id = v_driver.id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION transport.accept_mototaxi_ride_request(p_request_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = transport, pg_temp
AS $$
DECLARE v_ride transport.ride_requests%ROWTYPE; v_driver transport.drivers%ROWTYPE;
BEGIN
  SELECT * INTO v_ride FROM transport.ride_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_ride.status <> 'pendente' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Pedido não encontrado ou já respondido.');
  END IF;
  IF v_ride.expires_at <= now() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Este pedido expirou.');
  END IF;
  SELECT * INTO v_driver FROM transport.drivers WHERE id = v_ride.driver_id FOR UPDATE;
  IF NOT FOUND OR v_driver.user_id <> p_user_id OR v_driver.approval_status <> 'aprovado' OR NOT v_driver.is_available THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Motorista não autorizado ou indisponível.');
  END IF;
  IF EXISTS (
    SELECT 1 FROM transport.ride_requests
    WHERE driver_id = v_driver.id AND id <> v_ride.id
      AND status IN ('aceite','a_caminho','chegou_passageiro','em_viagem')
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Já existe uma viagem activa para este motorista.');
  END IF;
  UPDATE transport.ride_requests
  SET status = 'aceite', accepted_at = now(), responded_at = now(),
      trip_events = COALESCE(trip_events, '[]'::jsonb) ||
        jsonb_build_array(jsonb_build_object('status','aceite','at',now(),'label','Motorista aceitou o pedido.'))
  WHERE id = v_ride.id;
  UPDATE transport.drivers SET is_available = false, updated_at = now() WHERE id = v_driver.id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION transport.respond_mototaxi_fare_proposal(
  p_request_id uuid, p_passenger_user_id uuid, p_passenger_token uuid, p_accept boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = transport, pg_temp
AS $$
DECLARE v_ride transport.ride_requests%ROWTYPE; v_driver transport.drivers%ROWTYPE;
BEGIN
  SELECT * INTO v_ride FROM transport.ride_requests
  WHERE id = p_request_id AND passenger_user_id = p_passenger_user_id
    AND passenger_token = p_passenger_token FOR UPDATE;
  IF NOT FOUND OR v_ride.status <> 'proposta_enviada' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Proposta não encontrada ou já respondida.');
  END IF;
  IF v_ride.expires_at <= now() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'A proposta expirou.');
  END IF;
  IF NOT p_accept THEN
    UPDATE transport.ride_requests
    SET status = 'recusado', responded_at = now(),
        trip_events = COALESCE(trip_events, '[]'::jsonb) ||
          jsonb_build_array(jsonb_build_object('status','recusado','at',now(),'label','Passageiro recusou a proposta.'))
    WHERE id = v_ride.id;
    RETURN jsonb_build_object('ok', true, 'accepted', false, 'fareKz', NULL);
  END IF;
  SELECT * INTO v_driver FROM transport.drivers WHERE id = v_ride.driver_id FOR UPDATE;
  IF NOT FOUND OR v_driver.approval_status <> 'aprovado' OR NOT v_driver.is_available THEN
    RETURN jsonb_build_object('ok', false, 'error', 'O motorista já não está disponível.');
  END IF;
  IF EXISTS (
    SELECT 1 FROM transport.ride_requests
    WHERE driver_id = v_driver.id AND id <> v_ride.id
      AND status IN ('aceite','a_caminho','chegou_passageiro','em_viagem')
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'O motorista já tem outra viagem activa.');
  END IF;
  UPDATE transport.ride_requests
  SET status = 'aceite', accepted_at = now(), responded_at = now(),
      fare_estimate_kz = driver_proposed_fare_kz,
      trip_events = COALESCE(trip_events, '[]'::jsonb) ||
        jsonb_build_array(jsonb_build_object('status','aceite','at',now(),'label','Passageiro aceitou a proposta.'))
  WHERE id = v_ride.id;
  UPDATE transport.drivers SET is_available = false, updated_at = now() WHERE id = v_driver.id;
  RETURN jsonb_build_object('ok', true, 'accepted', true, 'fareKz', v_ride.driver_proposed_fare_kz);
END;
$$;

REVOKE ALL ON FUNCTION transport.set_mototaxi_driver_availability(uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION transport.accept_mototaxi_ride_request(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION transport.respond_mototaxi_fare_proposal(uuid, uuid, uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION transport.set_mototaxi_driver_availability(uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION transport.accept_mototaxi_ride_request(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION transport.respond_mototaxi_fare_proposal(uuid, uuid, uuid, boolean) TO service_role;

-- Expose only the transport schema through PostgREST. Table/function grants remain service_role-only.
ALTER ROLE authenticator SET pgrst.db_schemas = 'public, storage, graphql_public, transport';
NOTIFY pgrst, 'reload config';
