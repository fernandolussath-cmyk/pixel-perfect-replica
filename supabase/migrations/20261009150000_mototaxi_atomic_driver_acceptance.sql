BEGIN;

CREATE OR REPLACE FUNCTION public.accept_mototaxi_ride_request(
  p_request_id uuid,
  p_user_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_driver public.mototaxi_drivers%ROWTYPE;
  v_request public.mototaxi_ride_requests%ROWTYPE;
  v_now timestamptz := clock_timestamp();
  v_events jsonb;
BEGIN
  SELECT d.* INTO v_driver
    FROM public.mototaxi_drivers AS d
   WHERE d.user_id = p_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil de motoqueiro não encontrado.';
  END IF;
  IF v_driver.approval_status <> 'aprovado' THEN
    RAISE EXCEPTION 'Apenas um motoqueiro aprovado pode aceitar viagens.';
  END IF;

  SELECT r.* INTO v_request
    FROM public.mototaxi_ride_requests AS r
   WHERE r.id = p_request_id
     AND r.driver_id = v_driver.id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido não encontrado ou não pertence à tua conta.';
  END IF;
  IF v_request.status <> 'pendente' THEN
    RAISE EXCEPTION 'Este pedido já foi respondido.';
  END IF;

  v_events := COALESCE(v_request.trip_events, '[]'::jsonb);
  IF v_request.expires_at <= v_now THEN
    UPDATE public.mototaxi_ride_requests
       SET status = 'expirado',
           responded_at = v_now,
           trip_events = v_events || jsonb_build_array(jsonb_build_object(
             'status', 'expirado',
             'at', v_now,
             'label', 'Pedido expirou antes da resposta'
           ))
     WHERE id = v_request.id
       AND status = 'pendente';
    RETURN jsonb_build_object('ok', false, 'error', 'Este pedido já expirou. Atualiza a lista de viagens.');
  END IF;

  IF NOT v_driver.is_available THEN
    RAISE EXCEPTION 'Já não estás disponível para aceitar outra viagem.';
  END IF;
  IF EXISTS (
    SELECT 1
      FROM public.mototaxi_ride_requests AS active
     WHERE active.driver_id = v_driver.id
       AND active.status IN ('aceite', 'a_caminho', 'chegou_passageiro', 'em_viagem')
  ) THEN
    RAISE EXCEPTION 'Já tens uma viagem ativa. Termina-a antes de aceitar outro pedido.';
  END IF;

  UPDATE public.mototaxi_drivers
     SET is_available = false
   WHERE id = v_driver.id;

  UPDATE public.mototaxi_ride_requests
     SET status = 'aceite',
         responded_at = v_now,
         accepted_at = v_now,
         trip_events = v_events || jsonb_build_array(jsonb_build_object(
           'status', 'aceite',
           'at', v_now,
           'label', 'Viagem aceite pelo motoqueiro'
         ))
   WHERE id = v_request.id
     AND status = 'pendente';

  UPDATE public.mototaxi_ride_requests AS pending
     SET status = 'expirado',
         responded_at = v_now,
         trip_events = COALESCE(pending.trip_events, '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
           'status', 'expirado',
           'at', v_now,
           'label', 'Pedido encerrado porque o motoqueiro aceitou outra viagem'
         ))
   WHERE pending.driver_id = v_driver.id
     AND pending.status = 'pendente'
     AND pending.id <> v_request.id;

  RETURN jsonb_build_object('ok', true, 'status', 'aceite', 'request_id', v_request.id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_mototaxi_driver_availability(
  p_user_id uuid,
  p_available boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_driver public.mototaxi_drivers%ROWTYPE;
BEGIN
  SELECT d.* INTO v_driver
    FROM public.mototaxi_drivers AS d
   WHERE d.user_id = p_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Perfil de motoqueiro não encontrado.';
  END IF;
  IF v_driver.approval_status <> 'aprovado' THEN
    RAISE EXCEPTION 'Ainda não estás aprovado para receber pedidos de viagem.';
  END IF;
  IF p_available AND EXISTS (
    SELECT 1
      FROM public.mototaxi_ride_requests AS active
     WHERE active.driver_id = v_driver.id
       AND active.status IN ('aceite', 'a_caminho', 'chegou_passageiro', 'em_viagem')
  ) THEN
    RAISE EXCEPTION 'Termina primeiro a viagem ativa antes de ficares disponível para novos pedidos.';
  END IF;

  UPDATE public.mototaxi_drivers
     SET is_available = p_available
   WHERE id = v_driver.id;

  RETURN jsonb_build_object('ok', true, 'available', p_available);
END;
$function$;

REVOKE ALL ON FUNCTION public.accept_mototaxi_ride_request(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_mototaxi_driver_availability(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accept_mototaxi_ride_request(uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.set_mototaxi_driver_availability(uuid, boolean) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
