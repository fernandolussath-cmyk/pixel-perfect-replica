BEGIN;
CREATE TABLE IF NOT EXISTS public.food_restaurants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
 name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120), description text NOT NULL DEFAULT '',
 phone text NOT NULL, address text NOT NULL, municipality text NOT NULL DEFAULT 'Cuito',
 website text, logo_path text, status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovado','rejeitado','suspenso')),
 is_open boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.food_menu_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id uuid NOT NULL REFERENCES public.food_restaurants(id) ON DELETE CASCADE,
 title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120), description text NOT NULL DEFAULT '',
 category text NOT NULL CHECK (category IN ('Pratos','Bebidas','Sobremesas','Vinhos','Lanches','Outros')),
 price_kz numeric(12,2) NOT NULL CHECK (price_kz > 0), image_path text, available boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.food_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), restaurant_id uuid NOT NULL REFERENCES public.food_restaurants(id),
 customer_id uuid NOT NULL REFERENCES auth.users(id), customer_name text NOT NULL, customer_phone text NOT NULL,
 fulfillment text NOT NULL CHECK (fulfillment IN ('restaurante','levantamento','entrega_restaurante','expresso')),
 delivery_address text, notes text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'recebido' CHECK (status IN ('recebido','aceite','preparacao','pronto','enviado','concluido','cancelado')),
 total_kz numeric(12,2) NOT NULL CHECK (total_kz > 0),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.food_order_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL REFERENCES public.food_orders(id) ON DELETE CASCADE,
 menu_item_id uuid REFERENCES public.food_menu_items(id) ON DELETE SET NULL, title text NOT NULL,
 quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 30), unit_price_kz numeric(12,2) NOT NULL CHECK (unit_price_kz > 0)
);
CREATE TABLE IF NOT EXISTS public.food_order_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL REFERENCES public.food_orders(id) ON DELETE CASCADE,
 status text NOT NULL, message text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS food_menu_restaurant_idx ON public.food_menu_items(restaurant_id,available);
CREATE INDEX IF NOT EXISTS food_menu_category_idx ON public.food_menu_items(category,created_at DESC);
CREATE INDEX IF NOT EXISTS food_orders_restaurant_idx ON public.food_orders(restaurant_id,created_at DESC);
CREATE INDEX IF NOT EXISTS food_orders_customer_idx ON public.food_orders(customer_id,created_at DESC);
CREATE INDEX IF NOT EXISTS food_restaurants_status_idx ON public.food_restaurants(status);
CREATE INDEX IF NOT EXISTS food_events_order_idx ON public.food_order_events(order_id,created_at DESC);
ALTER TABLE public.food_restaurants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_menu_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.food_order_events ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.food_restaurants,public.food_menu_items TO anon,authenticated;
GRANT SELECT ON public.food_orders,public.food_order_items,public.food_order_events TO authenticated;
GRANT INSERT,UPDATE,DELETE ON public.food_menu_items TO authenticated;
CREATE POLICY "food restaurants public and owners" ON public.food_restaurants FOR SELECT USING (status='aprovado' OR owner_id=(SELECT auth.uid()) OR public.has_role((SELECT auth.uid()),'admin'));
CREATE POLICY "food menus public and owners" ON public.food_menu_items FOR SELECT USING (EXISTS (SELECT 1 FROM public.food_restaurants r WHERE r.id=restaurant_id AND (r.status='aprovado' OR r.owner_id=(SELECT auth.uid()) OR public.has_role((SELECT auth.uid()),'admin'))));
CREATE POLICY "food menus owner insert" ON public.food_menu_items FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM public.food_restaurants r WHERE r.id=restaurant_id AND r.owner_id=(SELECT auth.uid())));
CREATE POLICY "food menus owner update" ON public.food_menu_items FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM public.food_restaurants r WHERE r.id=restaurant_id AND r.owner_id=(SELECT auth.uid()))) WITH CHECK (EXISTS (SELECT 1 FROM public.food_restaurants r WHERE r.id=restaurant_id AND r.owner_id=(SELECT auth.uid())));
CREATE POLICY "food menus owner delete" ON public.food_menu_items FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM public.food_restaurants r WHERE r.id=restaurant_id AND r.owner_id=(SELECT auth.uid())));
CREATE POLICY "food orders participants" ON public.food_orders FOR SELECT TO authenticated USING (customer_id=(SELECT auth.uid()) OR EXISTS(SELECT 1 FROM public.food_restaurants r WHERE r.id=restaurant_id AND r.owner_id=(SELECT auth.uid())) OR public.has_role((SELECT auth.uid()),'admin'));
CREATE POLICY "food order items participants" ON public.food_order_items FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.food_orders o WHERE o.id=order_id AND (o.customer_id=(SELECT auth.uid()) OR EXISTS(SELECT 1 FROM public.food_restaurants r WHERE r.id=o.restaurant_id AND r.owner_id=(SELECT auth.uid())) OR public.has_role((SELECT auth.uid()),'admin'))));
CREATE POLICY "food events participants" ON public.food_order_events FOR SELECT TO authenticated USING (EXISTS(SELECT 1 FROM public.food_orders o WHERE o.id=order_id AND (o.customer_id=(SELECT auth.uid()) OR EXISTS(SELECT 1 FROM public.food_restaurants r WHERE r.id=o.restaurant_id AND r.owner_id=(SELECT auth.uid())) OR public.has_role((SELECT auth.uid()),'admin'))));
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types) VALUES ('food-media','food-media',true,5242880,ARRAY['image/jpeg','image/png','image/webp']) ON CONFLICT(id) DO UPDATE SET public=true,file_size_limit=5242880,allowed_mime_types=ARRAY['image/jpeg','image/png','image/webp'];
CREATE POLICY "food media upload owner" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='food-media' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);
CREATE POLICY "food media read" ON storage.objects FOR SELECT USING (bucket_id='food-media');
CREATE OR REPLACE FUNCTION public.save_food_restaurant(_name text,_description text,_phone text,_address text,_municipality text,_website text,_logo_path text,_is_open boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE rid uuid; uid uuid:=auth.uid();
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'Inicia sessão.'; END IF;
 IF length(trim(_name))<2 OR length(trim(_phone))<6 OR length(trim(_address))<3 THEN RAISE EXCEPTION 'Preenche nome, telefone e morada.'; END IF;
 IF length(_name)>120 OR length(_description)>1000 OR length(_phone)>40 OR length(_address)>240 OR length(_municipality)>80 OR length(coalesce(_website,''))>240 THEN RAISE EXCEPTION 'Campo demasiado longo.'; END IF;
 IF _logo_path IS NOT NULL AND _logo_path NOT LIKE uid::text||'/%' THEN RAISE EXCEPTION 'Logótipo inválido.'; END IF;
 INSERT INTO public.food_restaurants(owner_id,name,description,phone,address,municipality,website,logo_path,is_open,status)
 VALUES(uid,trim(_name),coalesce(_description,''),trim(_phone),trim(_address),coalesce(nullif(trim(_municipality),''),'Cuito'),nullif(trim(_website),''),_logo_path,_is_open,'pendente')
 ON CONFLICT(owner_id) DO UPDATE SET name=excluded.name,description=excluded.description,phone=excluded.phone,address=excluded.address,municipality=excluded.municipality,website=excluded.website,logo_path=coalesce(excluded.logo_path,public.food_restaurants.logo_path),is_open=excluded.is_open,updated_at=now()
 RETURNING id INTO rid;
 RETURN rid;
END $$;
CREATE OR REPLACE FUNCTION public.review_food_restaurant(_id uuid,_status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Apenas administrador.'; END IF;
 IF _status NOT IN ('aprovado','rejeitado','suspenso','pendente') THEN RAISE EXCEPTION 'Estado inválido.'; END IF;
 UPDATE public.food_restaurants SET status=_status,updated_at=now() WHERE id=_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Restaurante não encontrado.'; END IF;
END $$;
CREATE OR REPLACE FUNCTION public.place_food_order(_restaurant_id uuid,_name text,_phone text,_fulfillment text,_address text,_notes text,_items jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE uid uuid:=auth.uid(); oid uuid; total numeric(12,2):=0; line jsonb; item record; qty integer; n integer:=0;
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'Inicia sessão para encomendar.'; END IF;
 IF length(trim(_name))<2 OR length(trim(_phone))<6 OR length(_name)>120 OR length(_phone)>40 OR length(coalesce(_address,''))>240 OR length(coalesce(_notes,''))>1000 THEN RAISE EXCEPTION 'Dados de contacto inválidos.'; END IF;
 IF _fulfillment NOT IN ('restaurante','levantamento','entrega_restaurante','expresso') THEN RAISE EXCEPTION 'Modo de entrega inválido.'; END IF;
 IF _fulfillment IN ('entrega_restaurante','expresso') AND length(trim(coalesce(_address,'')))<5 THEN RAISE EXCEPTION 'Indica a morada de entrega.'; END IF;
 PERFORM 1 FROM public.food_restaurants WHERE id=_restaurant_id AND status='aprovado' AND is_open=true;
 IF NOT FOUND THEN RAISE EXCEPTION 'Restaurante indisponível.'; END IF;
 IF jsonb_typeof(_items)<>'array' OR jsonb_array_length(_items)<1 OR jsonb_array_length(_items)>30 THEN RAISE EXCEPTION 'Carrinho inválido.'; END IF;
 FOR line IN SELECT value FROM jsonb_array_elements(_items) LOOP
  IF jsonb_typeof(line->'quantity')<>'number' OR (line->>'quantity') !~ '^[0-9]+$' THEN RAISE EXCEPTION 'Quantidade inválida.'; END IF;
  qty:=(line->>'quantity')::integer;
  IF qty<1 OR qty>30 THEN RAISE EXCEPTION 'Quantidade inválida.'; END IF;
  SELECT id,title,price_kz INTO item FROM public.food_menu_items WHERE id=(line->>'id')::uuid AND restaurant_id=_restaurant_id AND available=true;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produto indisponível.'; END IF;
  total:=total+item.price_kz*qty; n:=n+1;
 END LOOP;
 IF total<=0 OR total>100000000 THEN RAISE EXCEPTION 'Valor inválido.'; END IF;
 INSERT INTO public.food_orders(restaurant_id,customer_id,customer_name,customer_phone,fulfillment,delivery_address,notes,total_kz)
 VALUES(_restaurant_id,uid,trim(_name),trim(_phone),_fulfillment,nullif(trim(coalesce(_address,'')),''),coalesce(_notes,''),total) RETURNING id INTO oid;
 FOR line IN SELECT value FROM jsonb_array_elements(_items) LOOP
  SELECT id,title,price_kz INTO item FROM public.food_menu_items WHERE id=(line->>'id')::uuid AND restaurant_id=_restaurant_id AND available=true;
  INSERT INTO public.food_order_items(order_id,menu_item_id,title,quantity,unit_price_kz) VALUES(oid,item.id,item.title,(line->>'quantity')::integer,item.price_kz);
 END LOOP;
 INSERT INTO public.food_order_events(order_id,status,message) VALUES(oid,'recebido','Encomenda recebida pelo restaurante.');
 RETURN oid;
END $$;
CREATE OR REPLACE FUNCTION public.advance_food_order(_id uuid,_status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE o public.food_orders%ROWTYPE; owner uuid;
BEGIN
 SELECT * INTO o FROM public.food_orders WHERE id=_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Encomenda não encontrada.'; END IF;
 SELECT owner_id INTO owner FROM public.food_restaurants WHERE id=o.restaurant_id;
 IF auth.uid()<>owner AND NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Sem autorização.'; END IF;
 IF NOT ((_status='aceite' AND o.status='recebido') OR (_status='preparacao' AND o.status='aceite') OR (_status='pronto' AND o.status='preparacao') OR (_status='enviado' AND o.status='pronto' AND o.fulfillment IN ('expresso','entrega_restaurante')) OR (_status='concluido' AND o.status IN ('pronto','enviado')) OR (_status='cancelado' AND o.status IN ('recebido','aceite'))) THEN RAISE EXCEPTION 'Transição de estado inválida.'; END IF;
 UPDATE public.food_orders SET status=_status,updated_at=now() WHERE id=_id;
 INSERT INTO public.food_order_events(order_id,status,message) VALUES(_id,_status,CASE _status WHEN 'aceite' THEN 'O restaurante confirmou a encomenda.' WHEN 'preparacao' THEN 'A tua refeição está em preparação.' WHEN 'pronto' THEN 'A tua encomenda está pronta!' WHEN 'enviado' THEN 'A tua encomenda saiu para entrega.' WHEN 'concluido' THEN 'Encomenda concluída. Obrigado!' ELSE 'A encomenda foi cancelada.' END);
END $$;
REVOKE ALL ON FUNCTION public.save_food_restaurant(text,text,text,text,text,text,text,boolean),public.review_food_restaurant(uuid,text),public.place_food_order(uuid,text,text,text,text,text,jsonb),public.advance_food_order(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_food_restaurant(text,text,text,text,text,text,text,boolean),public.review_food_restaurant(uuid,text),public.place_food_order(uuid,text,text,text,text,text,jsonb),public.advance_food_order(uuid,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;