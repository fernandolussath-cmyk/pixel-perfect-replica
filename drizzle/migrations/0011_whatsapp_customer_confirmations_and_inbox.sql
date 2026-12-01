CREATE TABLE public.whatsapp_customer_messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 reservation_id uuid NOT NULL UNIQUE REFERENCES public.product_reservations(id) ON DELETE CASCADE,
 recipient text NOT NULL, buyer_name text NOT NULL, order_code text NOT NULL,
 consent_at timestamptz NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sending','accepted','sent','delivered','read','failed','unknown')),
 message_id text UNIQUE, error_message text, provider_errors jsonb,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 sent_at timestamptz, delivered_at timestamptz, read_at timestamptz, failed_at timestamptz
);
GRANT SELECT ON public.whatsapp_customer_messages TO authenticated;
GRANT ALL ON public.whatsapp_customer_messages TO service_role;
ALTER TABLE public.whatsapp_customer_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_message_admin_read ON public.whatsapp_customer_messages FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));
CREATE INDEX whatsapp_customer_pending_idx ON public.whatsapp_customer_messages(status,created_at);
CREATE TABLE public.whatsapp_webhook_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), delivery_id text NOT NULL UNIQUE, event text NOT NULL,
 payload jsonb NOT NULL, received_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz,
 processing_error text, retry_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.whatsapp_webhook_events TO authenticated;
GRANT ALL ON public.whatsapp_webhook_events TO service_role;
ALTER TABLE public.whatsapp_webhook_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY webhook_admin_read ON public.whatsapp_webhook_events FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));
CREATE INDEX whatsapp_webhook_pending_idx ON public.whatsapp_webhook_events(retry_at,received_at) WHERE processed_at IS NULL;

CREATE FUNCTION public.claim_whatsapp_customer_messages(_limit integer DEFAULT 2)
RETURNS SETOF public.whatsapp_customer_messages LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 RETURN QUERY UPDATE public.whatsapp_customer_messages m SET status='sending', updated_at=now()
 WHERE m.id IN (SELECT id FROM public.whatsapp_customer_messages WHERE status='pending' ORDER BY created_at LIMIT LEAST(GREATEST(_limit,1),5) FOR UPDATE SKIP LOCKED) RETURNING m.*;
END $$;
REVOKE ALL ON FUNCTION public.claim_whatsapp_customer_messages(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_customer_messages(integer) TO service_role;

CREATE FUNCTION public.process_whatsapp_webhook_event(_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e public.whatsapp_webhook_events; s jsonb; mid uuid; t timestamptz; st text; all_matched boolean := true;
BEGIN
 SELECT * INTO e FROM public.whatsapp_webhook_events WHERE id=_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Evento inexistente'; END IF;
 IF e.processed_at IS NOT NULL THEN RETURN true; END IF;
 IF e.event='whatsapp.status' THEN
  FOR s IN SELECT value FROM jsonb_array_elements(coalesce(e.payload#>'{entry,0,changes,0,value,statuses}','[]'::jsonb)) LOOP
   SELECT id INTO mid FROM public.whatsapp_customer_messages WHERE message_id=s->>'id' FOR UPDATE;
   IF mid IS NULL THEN all_matched := false; CONTINUE; END IF;
   st := s->>'status';
   t := CASE WHEN s->>'timestamp' ~ '^[0-9]{1,12}$' THEN to_timestamp((s->>'timestamp')::double precision) ELSE NULL END;
   UPDATE public.whatsapp_customer_messages SET
    status=CASE WHEN st='read' THEN 'read' WHEN st='delivered' AND status<>'read' THEN 'delivered' WHEN st='sent' AND status NOT IN ('read','delivered','failed') THEN 'sent' WHEN st='failed' AND status NOT IN ('read','delivered') THEN 'failed' ELSE status END,
    sent_at=CASE WHEN st='sent' THEN coalesce(sent_at,t) ELSE sent_at END,
    delivered_at=CASE WHEN st='delivered' THEN coalesce(delivered_at,t) ELSE delivered_at END,
    read_at=CASE WHEN st='read' THEN coalesce(read_at,t) ELSE read_at END,
    failed_at=CASE WHEN st='failed' THEN coalesce(failed_at,t) ELSE failed_at END,
    provider_errors=CASE WHEN s ? 'errors' THEN coalesce(provider_errors,'[]'::jsonb)||s->'errors' ELSE provider_errors END,
    updated_at=now()
   WHERE id=mid;
  END LOOP;
 END IF;
 UPDATE public.whatsapp_webhook_events SET processed_at=CASE WHEN all_matched THEN now() ELSE NULL END,
 processing_error=CASE WHEN all_matched THEN NULL ELSE 'Aguardar identificador do envio' END,
 retry_at=now()+interval '30 minutes' WHERE id=_id;
 RETURN all_matched;
END $$;
REVOKE ALL ON FUNCTION public.process_whatsapp_webhook_event(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.process_whatsapp_webhook_event(uuid) TO service_role;

CREATE FUNCTION public.reconcile_whatsapp_customer_message(_message_id text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record;
BEGIN
 FOR r IN SELECT id FROM public.whatsapp_webhook_events WHERE processed_at IS NULL AND event='whatsapp.status'
 AND payload#>'{entry,0,changes,0,value,statuses}' @> jsonb_build_array(jsonb_build_object('id',_message_id)) ORDER BY received_at LIMIT 50 LOOP
 PERFORM public.process_whatsapp_webhook_event(r.id);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.reconcile_whatsapp_customer_message(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_whatsapp_customer_message(text) TO service_role;