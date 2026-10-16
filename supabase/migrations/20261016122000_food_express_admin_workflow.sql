BEGIN;
CREATE OR REPLACE FUNCTION public.review_food_delivery_request(_id uuid,_status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Apenas administrador.'; END IF;
 IF _status NOT IN ('solicitado','em_analise','atribuido','recolhido','entregue','cancelado') THEN RAISE EXCEPTION 'Estado inválido.'; END IF;
 UPDATE public.food_delivery_requests SET status=_status,updated_at=now() WHERE id=_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pedido de entrega não encontrado.'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.review_food_delivery_request(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.review_food_delivery_request(uuid,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;