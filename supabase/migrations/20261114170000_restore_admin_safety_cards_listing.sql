-- Restore the previously working cards listing; query manual holders separately.
-- Listagem admin dos cartões: manter a consulta original e estável da migração 0009.
-- A listagem de titulares presenciais fica separada para não bloquear os cartões existentes.
CREATE OR REPLACE FUNCTION public.admin_safety_cards() RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE cards jsonb; holders jsonb; events jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN
  RAISE EXCEPTION 'Acesso de administrador necessário' USING ERRCODE='42501';
 END IF;
 SELECT coalesce(jsonb_agg(public.safety_card_public(id)||jsonb_build_object('id',id,'token',public.safety_card_token(id),'holder_source',holder_source,'holder_id',holder_id) ORDER BY issued_at DESC),'[]'::jsonb)
 INTO cards FROM public.safety_cards;
 SELECT coalesce(jsonb_agg(h-'user_id'-'eligible'),'[]'::jsonb) INTO holders FROM (
  SELECT public.safety_holder('passageiro',id) h FROM public.mototaxi_passengers WHERE bi_status='verificado'
  UNION ALL
  SELECT public.safety_holder('motorista',id) FROM public.mototaxi_drivers WHERE bi_status='verificado' AND approval_status='aprovado'
 ) eligible;
 SELECT coalesce(jsonb_agg(jsonb_build_object('card_id',card_id,'event',event,'created_at',created_at) ORDER BY created_at DESC),'[]'::jsonb)
 INTO events FROM public.safety_card_events;
 RETURN jsonb_build_object('cards',cards,'holders',holders,'events',events);
END $$;
REVOKE ALL ON FUNCTION public.admin_safety_cards() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_safety_cards() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_safety_manual_holders() RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN
  RAISE EXCEPTION 'Acesso de administrador necessário' USING ERRCODE='42501';
 END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',m.id,'category',m.category,'name',m.full_name,'bi_number',m.bi_number,'province',m.province,'municipality',m.municipality,
  'phone',m.phone,'vehicle_type',m.vehicle_type,'vehicle_make',m.vehicle_make,'vehicle_model',m.vehicle_model,'vehicle_color',m.vehicle_color,'vehicle_plate',m.vehicle_plate,
  'status',m.status,'identity_verified_at',m.identity_verified_at,'documents_verified_at',m.documents_verified_at,'approved_at',m.approved_at,'created_at',m.created_at) ORDER BY m.created_at DESC),'[]'::jsonb)
 INTO result FROM public.safety_manual_holders m;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.admin_safety_manual_holders() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_safety_manual_holders() TO authenticated;
