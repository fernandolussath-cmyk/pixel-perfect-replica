BEGIN;

ALTER TABLE public.food_restaurants
  ADD COLUMN IF NOT EXISTS payment_methods text[] NOT NULL DEFAULT ARRAY['Dinheiro','Transferência bancária','Multicaixa Express'],
  ADD COLUMN IF NOT EXISTS payment_instructions text NOT NULL DEFAULT '';

ALTER TABLE public.food_orders
  ADD COLUMN IF NOT EXISTS payment_method text NOT NULL DEFAULT 'Dinheiro',
  ADD COLUMN IF NOT EXISTS payment_status text NOT NULL DEFAULT 'pendente' CHECK (payment_status IN ('pendente','confirmado','falhado','reembolsado')),
  ADD COLUMN IF NOT EXISTS commission_rate numeric(5,2) NOT NULL DEFAULT 5.00,
  ADD COLUMN IF NOT EXISTS commission_kz numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS commission_status text NOT NULL DEFAULT 'pendente' CHECK (commission_status IN ('pendente','paga','dispensada'));

UPDATE public.food_orders
SET commission_rate=5.00, commission_kz=round(total_kz*0.05,2)
WHERE commission_kz=0;

CREATE OR REPLACE FUNCTION public.calculate_food_order_commission()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  NEW.commission_rate := 5.00;
  NEW.commission_kz := round(NEW.total_kz * 0.05, 2);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS food_order_commission_before_write ON public.food_orders;
CREATE TRIGGER food_order_commission_before_write
BEFORE INSERT OR UPDATE OF total_kz ON public.food_orders
FOR EACH ROW EXECUTE FUNCTION public.calculate_food_order_commission();

CREATE TABLE IF NOT EXISTS public.food_delivery_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  food_order_id uuid NOT NULL UNIQUE REFERENCES public.food_orders(id) ON DELETE CASCADE,
  restaurant_id uuid NOT NULL REFERENCES public.food_restaurants(id) ON DELETE CASCADE,
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  pickup_address text NOT NULL,
  delivery_address text NOT NULL,
  recipient_name text NOT NULL,
  recipient_phone text NOT NULL,
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'solicitado' CHECK (status IN ('solicitado','em_analise','atribuido','recolhido','entregue','cancelado')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS food_delivery_requests_status_idx ON public.food_delivery_requests(status,created_at DESC);
ALTER TABLE public.food_delivery_requests ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.food_delivery_requests TO authenticated;
CREATE POLICY "food delivery request participants read" ON public.food_delivery_requests FOR SELECT TO authenticated
USING (
  public.has_role((SELECT auth.uid()),'admin')
  OR requested_by=(SELECT auth.uid())
  OR EXISTS (SELECT 1 FROM public.food_restaurants r WHERE r.id=restaurant_id AND r.owner_id=(SELECT auth.uid()))
);

DROP FUNCTION IF EXISTS public.place_food_order(uuid,text,text,text,text,text,jsonb);
CREATE OR REPLACE FUNCTION public.place_food_order(
  _restaurant_id uuid,_name text,_phone text,_fulfillment text,_address text,_notes text,_items jsonb,_payment_method text DEFAULT 'Dinheiro'
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE uid uuid:=auth.uid(); oid uuid; total numeric(12,2):=0; line jsonb; item record; qty integer;
DECLARE allowed_methods text[];
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'Inicia sessão para encomendar.'; END IF;
 IF length(trim(_name))<2 OR length(trim(_phone))<6 OR length(_name)>120 OR length(_phone)>40 OR length(coalesce(_address,''))>240 OR length(coalesce(_notes,''))>1000 THEN RAISE EXCEPTION 'Dados de contacto inválidos.'; END IF;
 IF _fulfillment NOT IN ('restaurante','levantamento','entrega_restaurante','expresso') THEN RAISE EXCEPTION 'Modo de entrega inválido.'; END IF;
 IF _fulfillment IN ('entrega_restaurante','expresso') AND length(trim(coalesce(_address,'')))<5 THEN RAISE EXCEPTION 'Indica a morada de entrega.'; END IF;
 SELECT payment_methods INTO allowed_methods FROM public.food_restaurants WHERE id=_restaurant_id AND status='aprovado' AND is_open=true;
 IF NOT FOUND THEN RAISE EXCEPTION 'Restaurante indisponível.'; END IF;
 IF NOT coalesce(_payment_method=ANY(allowed_methods),false) THEN RAISE EXCEPTION 'Escolhe um método de pagamento disponibilizado pelo restaurante.'; END IF;
 IF jsonb_typeof(_items)<>'array' OR jsonb_array_length(_items)<1 OR jsonb_array_length(_items)>30 THEN RAISE EXCEPTION 'Carrinho inválido.'; END IF;
 FOR line IN SELECT value FROM jsonb_array_elements(_items) LOOP
  IF jsonb_typeof(line->'quantity')<>'number' OR (line->>'quantity') !~ '^[0-9]+$' THEN RAISE EXCEPTION 'Quantidade inválida.'; END IF;
  qty:=(line->>'quantity')::integer;
  IF qty<1 OR qty>30 THEN RAISE EXCEPTION 'Quantidade inválida.'; END IF;
  SELECT id,title,price_kz INTO item FROM public.food_menu_items WHERE id=(line->>'id')::uuid AND restaurant_id=_restaurant_id AND available=true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produto indisponível.'; END IF;
  total:=total+item.price_kz*qty;
 END LOOP;
 IF total<=0 OR total>100000000 THEN RAISE EXCEPTION 'Valor inválido.'; END IF;
 INSERT INTO public.food_orders(restaurant_id,customer_id,customer_name,customer_phone,fulfillment,delivery_address,notes,total_kz,payment_method)
 VALUES(_restaurant_id,uid,trim(_name),trim(_phone),_fulfillment,nullif(trim(coalesce(_address,'')),''),coalesce(_notes,''),total,_payment_method) RETURNING id INTO oid;
 FOR line IN SELECT value FROM jsonb_array_elements(_items) LOOP
  SELECT id,title,price_kz INTO item FROM public.food_menu_items WHERE id=(line->>'id')::uuid AND restaurant_id=_restaurant_id AND available=true;
  INSERT INTO public.food_order_items(order_id,menu_item_id,title,quantity,unit_price_kz) VALUES(oid,item.id,item.title,(line->>'quantity')::integer,item.price_kz);
 END LOOP;
 INSERT INTO public.food_order_events(order_id,status,message) VALUES(oid,'recebido','Encomenda recebida pelo restaurante.');
 RETURN oid;
END $$;

CREATE OR REPLACE FUNCTION public.advance_food_order(_id uuid,_status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.food_orders%ROWTYPE; owner uuid; restaurant_name text; request_id uuid;
BEGIN
 SELECT * INTO o FROM public.food_orders WHERE id=_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Encomenda não encontrada.'; END IF;
 SELECT owner_id,name INTO owner,restaurant_name FROM public.food_restaurants WHERE id=o.restaurant_id;
 IF auth.uid()<>owner AND NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Sem autorização.'; END IF;
 IF NOT ((_status='aceite' AND o.status='recebido') OR (_status='preparacao' AND o.status='aceite') OR (_status='pronto' AND o.status='preparacao') OR (_status='enviado' AND o.status='pronto' AND o.fulfillment IN ('expresso','entrega_restaurante')) OR (_status='concluido' AND o.status IN ('pronto','enviado')) OR (_status='cancelado' AND o.status IN ('recebido','aceite'))) THEN RAISE EXCEPTION 'Transição de estado inválida.'; END IF;
 UPDATE public.food_orders SET status=_status,updated_at=now() WHERE id=_id;
 INSERT INTO public.food_order_events(order_id,status,message) VALUES(_id,_status,CASE _status WHEN 'aceite' THEN 'O restaurante confirmou a encomenda.' WHEN 'preparacao' THEN 'A tua refeição está em preparação.' WHEN 'pronto' THEN 'A tua encomenda está pronta!' WHEN 'enviado' THEN 'A tua encomenda saiu para entrega.' WHEN 'concluido' THEN 'Encomenda concluída. Obrigado!' ELSE 'A encomenda foi cancelada.' END);
 IF _status='pronto' AND o.fulfillment='expresso' THEN
   INSERT INTO public.food_delivery_requests(food_order_id,restaurant_id,requested_by,pickup_address,delivery_address,recipient_name,recipient_phone,notes)
   VALUES(o.id,o.restaurant_id,auth.uid(),(SELECT address FROM public.food_restaurants WHERE id=o.restaurant_id),coalesce(o.delivery_address,''),o.customer_name,o.customer_phone,coalesce(o.notes,''))
   ON CONFLICT(food_order_id) DO NOTHING RETURNING id INTO request_id;
   IF request_id IS NOT NULL THEN
     INSERT INTO public.notifications(type,recipient,message,metadata)
     VALUES('express_nova_entrega_alimentacao','admin','Pedido Bazar do Bié Express para recolher no restaurante '||coalesce(restaurant_name,'')||' e entregar a '||o.customer_name,jsonb_build_object('delivery_request_id',request_id,'food_order_id',o.id,'restaurant_id',o.restaurant_id));
   END IF;
 END IF;
END $$;

REVOKE ALL ON FUNCTION public.place_food_order(uuid,text,text,text,text,text,jsonb,text),public.advance_food_order(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.place_food_order(uuid,text,text,text,text,text,jsonb,text),public.advance_food_order(uuid,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;