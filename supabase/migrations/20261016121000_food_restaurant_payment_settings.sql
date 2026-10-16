BEGIN;
CREATE OR REPLACE FUNCTION public.save_food_restaurant(
 _name text,_description text,_phone text,_address text,_municipality text,_website text,_logo_path text,_is_open boolean,
 _payment_methods text[],_payment_instructions text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE rid uuid; uid uuid:=auth.uid(); methods text[];
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'Inicia sessão.'; END IF;
 IF length(trim(_name))<2 OR length(trim(_phone))<6 OR length(trim(_address))<3 THEN RAISE EXCEPTION 'Preenche nome, telefone e morada.'; END IF;
 IF length(_name)>120 OR length(_description)>1000 OR length(_phone)>40 OR length(_address)>240 OR length(_municipality)>80 OR length(coalesce(_website,''))>240 OR length(coalesce(_payment_instructions,''))>1000 THEN RAISE EXCEPTION 'Campo demasiado longo.'; END IF;
 IF _logo_path IS NOT NULL AND _logo_path NOT LIKE uid::text||'/%' THEN RAISE EXCEPTION 'Logótipo inválido.'; END IF;
 SELECT coalesce(array_agg(v),ARRAY[]::text[]) INTO methods
 FROM (SELECT DISTINCT trim(x) AS v FROM unnest(coalesce(_payment_methods,ARRAY[]::text[])) x WHERE trim(x) IN ('Dinheiro','Transferência bancária','Multicaixa Express','TPA no local')) s;
 IF cardinality(methods)=0 THEN RAISE EXCEPTION 'Selecciona pelo menos um método de pagamento.'; END IF;
 INSERT INTO public.food_restaurants(owner_id,name,description,phone,address,municipality,website,logo_path,is_open,status,payment_methods,payment_instructions)
 VALUES(uid,trim(_name),coalesce(_description,''),trim(_phone),trim(_address),coalesce(nullif(trim(_municipality),''),'Cuito'),nullif(trim(_website),''),_logo_path,_is_open,'pendente',methods,coalesce(_payment_instructions,''))
 ON CONFLICT(owner_id) DO UPDATE SET name=excluded.name,description=excluded.description,phone=excluded.phone,address=excluded.address,municipality=excluded.municipality,website=excluded.website,logo_path=coalesce(excluded.logo_path,public.food_restaurants.logo_path),is_open=excluded.is_open,payment_methods=excluded.payment_methods,payment_instructions=excluded.payment_instructions,updated_at=now()
 RETURNING id INTO rid;
 RETURN rid;
END $$;
REVOKE ALL ON FUNCTION public.save_food_restaurant(text,text,text,text,text,text,text,boolean,text[],text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_food_restaurant(text,text,text,text,text,text,text,boolean,text[],text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;