BEGIN;
CREATE OR REPLACE FUNCTION public.confirm_food_payment(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.food_orders%ROWTYPE; owner_id uuid;
BEGIN
 SELECT * INTO o FROM public.food_orders WHERE id=_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Encomenda não encontrada.'; END IF;
 SELECT r.owner_id INTO owner_id FROM public.food_restaurants r WHERE r.id=o.restaurant_id;
 IF auth.uid() IS DISTINCT FROM owner_id AND NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Sem autorização.'; END IF;
 IF o.status='cancelado' THEN RAISE EXCEPTION 'Não é possível confirmar o pagamento de uma encomenda cancelada.'; END IF;
 UPDATE public.food_orders SET payment_status='confirmado',updated_at=now() WHERE id=_id;
 INSERT INTO public.food_order_events(order_id,status,message) VALUES(_id,o.status,'Pagamento confirmado pelo restaurante.');
END $$;
REVOKE ALL ON FUNCTION public.confirm_food_payment(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.confirm_food_payment(uuid) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;