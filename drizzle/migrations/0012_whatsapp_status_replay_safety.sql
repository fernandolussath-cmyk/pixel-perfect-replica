CREATE OR REPLACE FUNCTION public.process_whatsapp_webhook_event(_id uuid)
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
    provider_errors=CASE WHEN s ? 'errors' THEN (SELECT jsonb_agg(DISTINCT value) FROM jsonb_array_elements(coalesce(provider_errors,'[]'::jsonb)||s->'errors')) ELSE provider_errors END,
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