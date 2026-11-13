-- Allow a verified driver to start a trip request by scanning a passenger's Bazar Seguro card.
ALTER TABLE public.mototaxi_ride_requests
  ADD COLUMN IF NOT EXISTS request_origin text NOT NULL DEFAULT 'passageiro'
  CHECK (request_origin IN ('passageiro','motorista'));

CREATE INDEX IF NOT EXISTS mototaxi_ride_requests_passenger_incoming_idx
  ON public.mototaxi_ride_requests (passenger_user_id, status, created_at DESC)
  WHERE request_origin = 'motorista';

CREATE OR REPLACE FUNCTION public.respond_driver_initiated_ride(
  p_request_id uuid,
  p_passenger_user_id uuid,
  p_accept boolean
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r public.mototaxi_ride_requests;
  d public.mototaxi_drivers;
  now_at timestamptz := now();
  next_events jsonb;
BEGIN
  IF p_passenger_user_id IS NULL THEN
    RETURN jsonb_build_object('ok',false,'error','Sessão do passageiro necessária.');
  END IF;

  SELECT * INTO r
  FROM public.mototaxi_ride_requests
  WHERE id = p_request_id
    AND passenger_user_id = p_passenger_user_id
    AND request_origin = 'motorista'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok',false,'error','Pedido não encontrado.');
  END IF;
  IF r.status <> 'pendente' THEN
    RETURN jsonb_build_object('ok',false,'error','Este pedido já foi respondido.');
  END IF;
  IF r.expires_at <= now_at THEN
    UPDATE public.mototaxi_ride_requests
      SET status = 'expirado', responded_at = now_at
      WHERE id = r.id;
    RETURN jsonb_build_object('ok',false,'error','Este pedido expirou.');
  END IF;

  next_events := coalesce(r.trip_events, '[]'::jsonb) ||
    jsonb_build_array(jsonb_build_object(
      'status', CASE WHEN p_accept THEN 'aceite' ELSE 'recusado' END,
      'at', now_at,
      'label', CASE WHEN p_accept THEN 'Passageiro aceitou o pedido iniciado pelo motorista'
                    ELSE 'Passageiro recusou o pedido iniciado pelo motorista' END
    ));

  IF p_accept THEN
    SELECT * INTO d FROM public.mototaxi_drivers WHERE id = r.driver_id FOR UPDATE;
    IF NOT FOUND OR d.approval_status <> 'aprovado' OR NOT d.is_available THEN
      RETURN jsonb_build_object('ok',false,'error','O motorista já não está disponível.');
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.mototaxi_ride_requests
      WHERE driver_id = d.id AND id <> r.id
        AND status IN ('aceite','a_caminho','chegou_passageiro','em_viagem')
    ) THEN
      RETURN jsonb_build_object('ok',false,'error','O motorista já tem uma viagem ativa.');
    END IF;
    UPDATE public.mototaxi_ride_requests
      SET status = 'aceite', accepted_at = now_at, responded_at = now_at,
          trip_events = next_events
      WHERE id = r.id;
    UPDATE public.mototaxi_drivers SET is_available = false WHERE id = d.id;
  ELSE
    UPDATE public.mototaxi_ride_requests
      SET status = 'recusado', responded_at = now_at, trip_events = next_events
      WHERE id = r.id;
  END IF;

  RETURN jsonb_build_object('ok',true,'accepted',p_accept);
END;
$$;

REVOKE ALL ON FUNCTION public.respond_driver_initiated_ride(uuid,uuid,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.respond_driver_initiated_ride(uuid,uuid,boolean) TO service_role;
NOTIFY pgrst, 'reload schema';
