-- Admin-only QR tokens for printing/reissuing the visual safety card.
CREATE OR REPLACE FUNCTION public.admin_safety_cards() RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE cards jsonb; holders jsonb; events jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN
  RAISE EXCEPTION 'Acesso de administrador necessário' USING ERRCODE='42501';
 END IF;
 SELECT coalesce(jsonb_agg(public.safety_card_public(id)||jsonb_build_object('id',id,'token',public.safety_card_token(id)) ORDER BY issued_at DESC),'[]'::jsonb)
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
