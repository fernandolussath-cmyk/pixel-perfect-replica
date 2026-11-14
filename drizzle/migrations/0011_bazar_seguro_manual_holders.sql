-- Bazar Seguro: titulares presenciais registados pela administração (sem conta, sem auth.users).
-- Aditiva: cartões existentes ficam holder_source='conta' e continuam a funcionar.

CREATE TABLE IF NOT EXISTS public.safety_manual_holders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 category text NOT NULL CHECK (category IN ('passageiro','motorista')),
 full_name text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 3 AND 120),
 bi_number text NOT NULL CHECK (bi_number ~ '^[A-Z0-9]{6,20}$'),
 province text NOT NULL,
 municipality text NOT NULL,
 phone text CHECK (phone IS NULL OR phone ~ '^\+?[0-9 ]{7,20}$'),
 vehicle_type text, vehicle_make text, vehicle_model text, vehicle_color text, vehicle_plate text,
 status text NOT NULL DEFAULT 'activo' CHECK (status IN ('activo','suspenso')),
 identity_verified_by uuid NOT NULL, identity_verified_at timestamptz NOT NULL DEFAULT now(),
 documents_verified_by uuid, documents_verified_at timestamptz,
 approved_by uuid, approved_at timestamptz,
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (category='passageiro' OR (vehicle_type IS NOT NULL AND vehicle_make IS NOT NULL AND vehicle_model IS NOT NULL AND vehicle_color IS NOT NULL AND vehicle_plate IS NOT NULL AND documents_verified_at IS NOT NULL AND approved_at IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS safety_manual_holders_bi_unique ON public.safety_manual_holders(category,bi_number);
REVOKE ALL ON public.safety_manual_holders FROM anon, authenticated;
GRANT ALL ON public.safety_manual_holders TO service_role;
ALTER TABLE public.safety_manual_holders ENABLE ROW LEVEL SECURITY;
-- Sem políticas para anon/authenticated: leitura e escrita apenas via funções admin abaixo.

-- Cartões: origem do titular. Cartões presenciais não têm user_id.
ALTER TABLE public.safety_cards ADD COLUMN IF NOT EXISTS holder_source text NOT NULL DEFAULT 'conta';
ALTER TABLE public.safety_cards DROP CONSTRAINT IF EXISTS safety_cards_holder_source_check;
ALTER TABLE public.safety_cards ADD CONSTRAINT safety_cards_holder_source_check CHECK (holder_source IN ('conta','presencial'));
ALTER TABLE public.safety_cards ALTER COLUMN user_id DROP NOT NULL;
ALTER TABLE public.safety_cards DROP CONSTRAINT IF EXISTS safety_cards_source_user_check;
ALTER TABLE public.safety_cards ADD CONSTRAINT safety_cards_source_user_check CHECK ((holder_source='conta') = (user_id IS NOT NULL));
CREATE UNIQUE INDEX IF NOT EXISTS safety_cards_one_current_manual ON public.safety_cards(holder_id,category) WHERE holder_source='presencial' AND status IN ('ACTIVO','BLOQUEADO');
GRANT SELECT (holder_source) ON public.safety_cards TO authenticated;


-- Dados do titular presencial (uso interno).
CREATE OR REPLACE FUNCTION public.safety_manual_holder(_holder uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public,pg_temp AS $$
 SELECT jsonb_build_object('holder_id',m.id,'category',m.category,'name',m.full_name,'municipality',m.municipality,
  'eligible', m.status='activo' AND m.identity_verified_at IS NOT NULL AND (m.category='passageiro' OR (m.documents_verified_at IS NOT NULL AND m.approved_at IS NOT NULL)),
  'vehicle_make',m.vehicle_make,'vehicle_model',m.vehicle_model,'vehicle_color',m.vehicle_color,'vehicle_plate',m.vehicle_plate)
 FROM public.safety_manual_holders m WHERE m.id=_holder
$$;
REVOKE ALL ON FUNCTION public.safety_manual_holder(uuid) FROM PUBLIC,anon,authenticated;

-- Vista pública: mesmos campos de sempre, nunca BI, telefone ou ids.
CREATE OR REPLACE FUNCTION public.safety_card_public(_id uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c public.safety_cards; h jsonb; s text;
BEGIN
 SELECT * INTO c FROM public.safety_cards WHERE id=_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','NÃO ENCONTRADO'); END IF;
 h:=CASE WHEN c.holder_source='presencial' THEN public.safety_manual_holder(c.holder_id) ELSE public.safety_holder(c.category,c.holder_id) END;
 s:=CASE WHEN c.status<>'ACTIVO' THEN c.status WHEN NOT coalesce((h->>'eligible')::boolean,false) THEN 'BLOQUEADO' WHEN c.expires_at<=now() THEN 'EXPIRADO' ELSE 'ACTIVO' END;
 RETURN jsonb_build_object('status',s,'name',h->>'name','category',c.category,'municipality',h->>'municipality','public_code',c.public_code,'issued_at',c.issued_at,'expires_at',c.expires_at)
 || CASE WHEN c.category='motorista' THEN jsonb_build_object('vehicle_make',h->>'vehicle_make','vehicle_model',h->>'vehicle_model','vehicle_color',h->>'vehicle_color','vehicle_plate',h->>'vehicle_plate') ELSE '{}'::jsonb END;
END $$;
REVOKE ALL ON FUNCTION public.safety_card_public(uuid) FROM PUBLIC,anon,authenticated;

-- Emissão/renovação presencial: mesmo token HMAC, código público e validade de 90 dias.
CREATE OR REPLACE FUNCTION public.safety_issue_manual(_holder uuid,_renew boolean DEFAULT false) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions,pg_temp AS $$
DECLARE h jsonb; cat text; oldid uuid; cid uuid:=gen_random_uuid(); tok text;
BEGIN
 PERFORM 1 FROM public.safety_manual_holders WHERE id=_holder FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Titular não encontrado'; END IF;
 h:=public.safety_manual_holder(_holder);
 IF NOT coalesce((h->>'eligible')::boolean,false) THEN RAISE EXCEPTION 'Titular não elegível'; END IF;
 cat:=h->>'category';
 PERFORM pg_advisory_xact_lock(hashtextextended(_holder::text||cat||'presencial',0));
 SELECT id INTO oldid FROM public.safety_cards WHERE holder_source='presencial' AND holder_id=_holder AND category=cat AND status IN ('ACTIVO','BLOQUEADO') FOR UPDATE;
 IF oldid IS NOT NULL AND NOT _renew THEN RETURN oldid; END IF;
 IF oldid IS NOT NULL THEN
  UPDATE public.safety_cards SET status='SUBSTITUÍDO' WHERE id=oldid;
  INSERT INTO public.safety_card_events(card_id,event,actor_id) VALUES(oldid,'SUBSTITUIÇÃO',auth.uid());
 END IF;
 tok:=public.safety_card_token(cid);
 INSERT INTO public.safety_cards(id,user_id,holder_id,category,holder_source,public_code,token_hash,created_by)
 VALUES(cid,NULL,_holder,cat,'presencial','BS-'||upper(encode(extensions.gen_random_bytes(8),'hex')),encode(extensions.digest(tok,'sha256'),'hex'),auth.uid());
 IF oldid IS NOT NULL THEN UPDATE public.safety_cards SET replaced_by=cid WHERE id=oldid; END IF;
 INSERT INTO public.safety_card_events(card_id,event,actor_id) VALUES(cid,CASE WHEN _renew THEN 'RENOVAÇÃO' ELSE 'EMISSÃO' END,auth.uid());
 RETURN cid;
END $$;
REVOKE ALL ON FUNCTION public.safety_issue_manual(uuid,boolean) FROM PUBLIC,anon,authenticated;

-- Gestão: mesma assinatura; acrescenta 'emitir_presencial' e renovação por origem.
CREATE OR REPLACE FUNCTION public.manage_safety_card(_action text,_category text DEFAULT NULL,_holder uuid DEFAULT NULL,_card uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE c public.safety_cards; cid uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Acesso de administrador necessário' USING ERRCODE='42501'; END IF;
 IF _action='emitir' THEN cid:=public.safety_issue_internal(_category,_holder,false);
 ELSIF _action='emitir_presencial' THEN cid:=public.safety_issue_manual(_holder,false);
 ELSE
  SELECT * INTO c FROM public.safety_cards WHERE id=_card;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cartão não encontrado'; END IF;
  IF c.holder_source='presencial' THEN PERFORM 1 FROM public.safety_manual_holders WHERE id=c.holder_id FOR UPDATE;
  ELSIF c.category='passageiro' THEN PERFORM 1 FROM public.mototaxi_passengers WHERE id=c.holder_id FOR UPDATE;
  ELSE PERFORM 1 FROM public.mototaxi_drivers WHERE id=c.holder_id FOR UPDATE; END IF;
  SELECT * INTO c FROM public.safety_cards WHERE id=_card FOR UPDATE;
  IF _action='renovar' THEN
   IF c.status IN ('SUBSTITUÍDO','REVOGADO') THEN RAISE EXCEPTION 'Cartão não renovável'; END IF;
   IF c.holder_source='presencial' THEN cid:=public.safety_issue_manual(c.holder_id,true);
   ELSE cid:=public.safety_issue_internal(c.category,c.holder_id,true); END IF;
  ELSIF _action IN ('bloquear','revogar') THEN
   IF c.status NOT IN ('ACTIVO','BLOQUEADO') THEN RAISE EXCEPTION 'Estado não permite esta acção'; END IF;
   UPDATE public.safety_cards SET status=CASE WHEN _action='bloquear' THEN 'BLOQUEADO' ELSE 'REVOGADO' END WHERE id=c.id;
   INSERT INTO public.safety_card_events(card_id,event,actor_id) VALUES(c.id,CASE WHEN _action='bloquear' THEN 'BLOQUEIO' ELSE 'REVOGAÇÃO' END,auth.uid());
   cid:=c.id;
  ELSE RAISE EXCEPTION 'Acção inválida'; END IF;
 END IF;
 RETURN public.safety_card_public(cid);
END $$;
REVOKE ALL ON FUNCTION public.manage_safety_card(text,text,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.manage_safety_card(text,text,uuid,uuid) TO authenticated;

-- Registo presencial: exige conferência do BI original; motorista exige documentos + aprovação.
CREATE OR REPLACE FUNCTION public.admin_save_manual_holder(
 _category text,_full_name text,_bi_number text,_province text,_municipality text,_phone text,
 _identity_confirmed boolean,_vehicle_type text DEFAULT NULL,_vehicle_make text DEFAULT NULL,_vehicle_model text DEFAULT NULL,
 _vehicle_color text DEFAULT NULL,_vehicle_plate text DEFAULT NULL,_documents_confirmed boolean DEFAULT false,_approved boolean DEFAULT false
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
DECLARE uid uuid:=auth.uid(); hid uuid; bi text:=upper(regexp_replace(coalesce(_bi_number,''),'\s','','g'));
BEGIN
 IF uid IS NULL OR NOT public.has_role(uid,'admin') THEN RAISE EXCEPTION 'Acesso de administrador necessário' USING ERRCODE='42501'; END IF;
 IF NOT coalesce(_identity_confirmed,false) THEN RAISE EXCEPTION 'Confirmação presencial do BI original obrigatória'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.municipalities WHERE country='Angola' AND active AND province=_province AND name=_municipality) THEN RAISE EXCEPTION 'Município inválido'; END IF;
 IF _category='motorista' AND (NOT coalesce(_documents_confirmed,false) OR NOT coalesce(_approved,false)) THEN RAISE EXCEPTION 'Motorista exige documentação conferida e aprovação'; END IF;
 IF EXISTS (SELECT 1 FROM public.safety_manual_holders WHERE category=_category AND bi_number=bi) THEN RAISE EXCEPTION 'Já existe um titular presencial com este BI' USING ERRCODE='23505'; END IF;
 INSERT INTO public.safety_manual_holders(category,full_name,bi_number,province,municipality,phone,vehicle_type,vehicle_make,vehicle_model,vehicle_color,vehicle_plate,
  identity_verified_by,documents_verified_by,documents_verified_at,approved_by,approved_at,created_by)
 VALUES(_category,btrim(_full_name),bi,_province,_municipality,nullif(btrim(coalesce(_phone,'')),''),
  CASE WHEN _category='motorista' THEN btrim(_vehicle_type) END,CASE WHEN _category='motorista' THEN btrim(_vehicle_make) END,
  CASE WHEN _category='motorista' THEN btrim(_vehicle_model) END,CASE WHEN _category='motorista' THEN btrim(_vehicle_color) END,
  CASE WHEN _category='motorista' THEN upper(btrim(_vehicle_plate)) END,
  uid,CASE WHEN _category='motorista' THEN uid END,CASE WHEN _category='motorista' THEN now() END,
  CASE WHEN _category='motorista' THEN uid END,CASE WHEN _category='motorista' THEN now() END,uid)
 RETURNING id INTO hid;
 RETURN hid;
END $$;
REVOKE ALL ON FUNCTION public.admin_save_manual_holder(text,text,text,text,text,text,boolean,text,text,text,text,text,boolean,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_save_manual_holder(text,text,text,text,text,text,boolean,text,text,text,text,text,boolean,boolean) TO authenticated;

-- Suspender/reactivar titular presencial; suspensão bloqueia o cartão activo.
CREATE OR REPLACE FUNCTION public.admin_set_manual_holder_status(_holder uuid,_status text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Acesso de administrador necessário' USING ERRCODE='42501'; END IF;
 IF _status NOT IN ('activo','suspenso') THEN RAISE EXCEPTION 'Estado inválido'; END IF;
 UPDATE public.safety_manual_holders SET status=_status,updated_at=now() WHERE id=_holder;
 IF NOT FOUND THEN RAISE EXCEPTION 'Titular não encontrado'; END IF;
 IF _status='suspenso' THEN
  WITH changed AS (UPDATE public.safety_cards SET status='BLOQUEADO' WHERE holder_source='presencial' AND holder_id=_holder AND status='ACTIVO' RETURNING id)
  INSERT INTO public.safety_card_events(card_id,event,actor_id) SELECT id,'BLOQUEIO',auth.uid() FROM changed;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.admin_set_manual_holder_status(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_set_manual_holder_status(uuid,text) TO authenticated;

-- Listagem admin dos cartões: manter a consulta original e estável da migração 0009.
-- A listagem de titulares presenciais fica separada para não bloquear os cartões existentes.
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
