CREATE TABLE public.safety_card_keys (id boolean PRIMARY KEY DEFAULT true CHECK (id), secret bytea NOT NULL DEFAULT extensions.gen_random_bytes(32));
GRANT ALL ON public.safety_card_keys TO service_role;
ALTER TABLE public.safety_card_keys ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.safety_cards (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, holder_id uuid NOT NULL,
 category text NOT NULL CHECK (category IN ('passageiro','motorista')),
 public_code text NOT NULL UNIQUE, token_hash text NOT NULL UNIQUE,
 status text NOT NULL DEFAULT 'ACTIVO' CHECK (status IN ('ACTIVO','BLOQUEADO','REVOGADO','SUBSTITUÍDO')),
 issued_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT (now()+interval '90 days'),
 replaced_by uuid REFERENCES public.safety_cards(id), created_by uuid,
 CHECK (expires_at = issued_at + interval '90 days')
);
GRANT SELECT (id,user_id,holder_id,category,public_code,status,issued_at,expires_at,replaced_by,created_by) ON public.safety_cards TO authenticated;
GRANT ALL ON public.safety_cards TO service_role;
ALTER TABLE public.safety_cards ENABLE ROW LEVEL SECURITY;
CREATE POLICY safety_cards_read ON public.safety_cards FOR SELECT TO authenticated USING (user_id=auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE UNIQUE INDEX safety_cards_one_current ON public.safety_cards(user_id,category) WHERE status IN ('ACTIVO','BLOQUEADO');
CREATE TABLE public.safety_card_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), card_id uuid NOT NULL REFERENCES public.safety_cards(id),
 event text NOT NULL CHECK (event IN ('EMISSÃO','RENOVAÇÃO','BLOQUEIO','REVOGAÇÃO','SUBSTITUIÇÃO')),
 actor_id uuid, created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.safety_card_events TO authenticated;
GRANT ALL ON public.safety_card_events TO service_role;
ALTER TABLE public.safety_card_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY safety_events_admin ON public.safety_card_events FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
-- A random private key generates opaque HMAC tokens. Only their SHA-256 hash is stored with cards.
CREATE FUNCTION public.safety_card_token(_id uuid) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
DECLARE k bytea;
BEGIN
 INSERT INTO public.safety_card_keys(id) VALUES(true) ON CONFLICT DO NOTHING;
 SELECT secret INTO k FROM public.safety_card_keys WHERE id;
 RETURN encode(extensions.hmac(convert_to(_id::text,'UTF8'),k,'sha256'),'hex');
END $$;
REVOKE ALL ON FUNCTION public.safety_card_token(uuid) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.safety_holder(_category text,_holder uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE result jsonb;
BEGIN
 IF _category='passageiro' THEN
  SELECT jsonb_build_object('user_id',p.user_id,'holder_id',p.id,'category',_category,'name',p.full_name,'municipality',coalesce(pr.municipality,''),'eligible',p.bi_status='verificado') INTO result FROM public.mototaxi_passengers p LEFT JOIN public.profiles pr ON pr.id=p.user_id WHERE p.id=_holder;
 ELSIF _category='motorista' THEN
  SELECT jsonb_build_object('user_id',d.user_id,'holder_id',d.id,'category',_category,'name',d.full_name,'municipality',d.municipality,'eligible',d.bi_status='verificado' AND d.approval_status='aprovado','vehicle_make',d.vehicle_make,'vehicle_model',d.vehicle_model,'vehicle_color',d.vehicle_color,'vehicle_plate',d.vehicle_plate) INTO result FROM public.mototaxi_drivers d WHERE d.id=_holder;
 END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.safety_holder(text,uuid) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.safety_card_public(_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c public.safety_cards; h jsonb; s text;
BEGIN
 SELECT * INTO c FROM public.safety_cards WHERE id=_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','NÃO ENCONTRADO'); END IF;
 h:=public.safety_holder(c.category,c.holder_id);
 s:=CASE WHEN c.status<>'ACTIVO' THEN c.status WHEN NOT coalesce((h->>'eligible')::boolean,false) THEN 'BLOQUEADO' WHEN c.expires_at<=now() THEN 'EXPIRADO' ELSE 'ACTIVO' END;
 RETURN jsonb_build_object('status',s,'name',h->>'name','category',c.category,'municipality',h->>'municipality','public_code',c.public_code,'issued_at',c.issued_at,'expires_at',c.expires_at)
 || CASE WHEN c.category='motorista' THEN jsonb_build_object('vehicle_make',h->>'vehicle_make','vehicle_model',h->>'vehicle_model','vehicle_color',h->>'vehicle_color','vehicle_plate',h->>'vehicle_plate') ELSE '{}'::jsonb END;
END $$;
REVOKE ALL ON FUNCTION public.safety_card_public(uuid) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.verify_safety_card(_token text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
DECLARE cid uuid;
BEGIN
 IF _token IS NULL OR _token !~ '^[a-f0-9]{64}$' THEN RETURN jsonb_build_object('status','NÃO ENCONTRADO'); END IF;
 SELECT id INTO cid FROM public.safety_cards WHERE token_hash=encode(extensions.digest(_token,'sha256'),'hex');
 RETURN public.safety_card_public(cid);
END $$;
REVOKE ALL ON FUNCTION public.verify_safety_card(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_safety_card(text) TO anon,authenticated,service_role;
CREATE FUNCTION public.safety_issue_internal(_category text,_holder uuid,_renew boolean DEFAULT false) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
DECLARE h jsonb; uid uuid; oldid uuid; cid uuid:=gen_random_uuid(); tok text;
BEGIN
 IF _category='passageiro' THEN PERFORM 1 FROM public.mototaxi_passengers WHERE id=_holder FOR UPDATE;
 ELSIF _category='motorista' THEN PERFORM 1 FROM public.mototaxi_drivers WHERE id=_holder FOR UPDATE;
 ELSE RAISE EXCEPTION 'Categoria inválida'; END IF;
 h:=public.safety_holder(_category,_holder);
 IF h IS NULL OR NOT coalesce((h->>'eligible')::boolean,false) THEN RAISE EXCEPTION 'Titular não elegível'; END IF;
 uid:=(h->>'user_id')::uuid;
 PERFORM pg_advisory_xact_lock(hashtextextended(uid::text||_category,0));
 SELECT id INTO oldid FROM public.safety_cards WHERE user_id=uid AND category=_category AND status IN ('ACTIVO','BLOQUEADO') FOR UPDATE;
 IF oldid IS NOT NULL AND NOT _renew THEN RETURN oldid; END IF;
 IF oldid IS NOT NULL THEN
  UPDATE public.safety_cards SET status='SUBSTITUÍDO' WHERE id=oldid;
  INSERT INTO public.safety_card_events(card_id,event,actor_id) VALUES(oldid,'SUBSTITUIÇÃO',auth.uid());
 END IF;
 tok:=public.safety_card_token(cid);
 INSERT INTO public.safety_cards(id,user_id,holder_id,category,public_code,token_hash,created_by) VALUES(cid,uid,_holder,_category,'BS-'||upper(encode(extensions.gen_random_bytes(8),'hex')),encode(extensions.digest(tok,'sha256'),'hex'),auth.uid());
 IF oldid IS NOT NULL THEN UPDATE public.safety_cards SET replaced_by=cid WHERE id=oldid; END IF;
 INSERT INTO public.safety_card_events(card_id,event,actor_id) VALUES(cid,CASE WHEN _renew THEN 'RENOVAÇÃO' ELSE 'EMISSÃO' END,auth.uid());
 RETURN cid;
END $$;
REVOKE ALL ON FUNCTION public.safety_issue_internal(text,uuid,boolean) FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.manage_safety_card(_action text,_category text DEFAULT NULL,_holder uuid DEFAULT NULL,_card uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c public.safety_cards; cid uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Acesso de administrador necessário' USING ERRCODE='42501'; END IF;
 IF _action='emitir' THEN cid:=public.safety_issue_internal(_category,_holder,false);
 ELSE
  SELECT * INTO c FROM public.safety_cards WHERE id=_card;
  IF c.category='passageiro' THEN PERFORM 1 FROM public.mototaxi_passengers WHERE id=c.holder_id FOR UPDATE;
  ELSE PERFORM 1 FROM public.mototaxi_drivers WHERE id=c.holder_id FOR UPDATE; END IF;
  SELECT * INTO c FROM public.safety_cards WHERE id=_card FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cartão não encontrado'; END IF;
  IF _action='renovar' THEN
   IF c.status IN ('SUBSTITUÍDO','REVOGADO') THEN RAISE EXCEPTION 'Cartão não renovável'; END IF;
   cid:=public.safety_issue_internal(c.category,c.holder_id,true);
  ELSIF _action IN ('bloquear','revogar') THEN
   IF c.status NOT IN ('ACTIVO','BLOQUEADO') THEN RAISE EXCEPTION 'Estado não permite esta acção'; END IF;
   UPDATE public.safety_cards SET status=CASE WHEN _action='bloquear' THEN 'BLOQUEADO' ELSE 'REVOGADO' END WHERE id=c.id;
   INSERT INTO public.safety_card_events(card_id,event,actor_id) VALUES(c.id,CASE WHEN _action='bloquear' THEN 'BLOQUEIO' ELSE 'REVOGAÇÃO' END,auth.uid());
   cid:=c.id;
  ELSE RAISE EXCEPTION 'Acção inválida'; END IF;
 END IF;
 RETURN public.safety_card_public(cid);
END $$;
REVOKE ALL ON FUNCTION public.manage_safety_card(text,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.manage_safety_card(text,text,uuid,uuid) TO authenticated;
CREATE FUNCTION public.my_safety_cards() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sessão necessária' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(public.safety_card_public(id)||jsonb_build_object('token',public.safety_card_token(id)) ORDER BY issued_at DESC),'[]'::jsonb) INTO result FROM public.safety_cards WHERE user_id=auth.uid();
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.my_safety_cards() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_safety_cards() TO authenticated;
CREATE FUNCTION public.admin_safety_cards() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE cards jsonb; holders jsonb; events jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Acesso de administrador necessário' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(public.safety_card_public(id)||jsonb_build_object('id',id) ORDER BY issued_at DESC),'[]'::jsonb) INTO cards FROM public.safety_cards;
 SELECT coalesce(jsonb_agg(h-'user_id'-'eligible'),'[]'::jsonb) INTO holders FROM (
 SELECT public.safety_holder('passageiro',id) h FROM public.mototaxi_passengers WHERE bi_status='verificado'
 UNION ALL SELECT public.safety_holder('motorista',id) FROM public.mototaxi_drivers WHERE bi_status='verificado' AND approval_status='aprovado') eligible;
 SELECT coalesce(jsonb_agg(jsonb_build_object('card_id',card_id,'event',event,'created_at',created_at) ORDER BY created_at DESC),'[]'::jsonb) INTO events FROM public.safety_card_events;
 RETURN jsonb_build_object('cards',cards,'holders',holders,'events',events);
END $$;
REVOKE ALL ON FUNCTION public.admin_safety_cards() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_safety_cards() TO authenticated;
CREATE FUNCTION public.safety_eligibility_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE eligible boolean; was_eligible boolean:=false; cat text;
BEGIN
 cat:=CASE WHEN TG_TABLE_NAME='mototaxi_passengers' THEN 'passageiro' ELSE 'motorista' END;
 IF cat='passageiro' THEN
  eligible:=NEW.bi_status='verificado';
  IF TG_OP='UPDATE' THEN was_eligible:=OLD.bi_status='verificado'; END IF;
 ELSE
  eligible:=NEW.bi_status='verificado' AND NEW.approval_status='aprovado';
  IF TG_OP='UPDATE' THEN was_eligible:=OLD.bi_status='verificado' AND OLD.approval_status='aprovado'; END IF;
 END IF;
 IF eligible AND NOT was_eligible THEN PERFORM public.safety_issue_internal(cat,NEW.id,false);
 ELSIF NOT eligible AND was_eligible THEN
  WITH changed AS (UPDATE public.safety_cards SET status='BLOQUEADO' WHERE holder_id=NEW.id AND category=cat AND status='ACTIVO' RETURNING id)
  INSERT INTO public.safety_card_events(card_id,event,actor_id) SELECT id,'BLOQUEIO',auth.uid() FROM changed;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.safety_eligibility_trigger() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER safety_passenger_eligibility AFTER INSERT OR UPDATE OF bi_status ON public.mototaxi_passengers FOR EACH ROW EXECUTE FUNCTION public.safety_eligibility_trigger();
CREATE TRIGGER safety_driver_eligibility AFTER INSERT OR UPDATE OF bi_status,approval_status ON public.mototaxi_drivers FOR EACH ROW EXECUTE FUNCTION public.safety_eligibility_trigger();