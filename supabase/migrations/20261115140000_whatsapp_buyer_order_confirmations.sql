BEGIN;

CREATE TABLE IF NOT EXISTS public.whatsapp_buyer_order_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id uuid NOT NULL UNIQUE REFERENCES public.product_reservations(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','sending','sent','failed')),
  consent_at timestamptz NOT NULL DEFAULT now(),
  message_id text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS whatsapp_buyer_order_notifications_status_idx
  ON public.whatsapp_buyer_order_notifications(status, updated_at DESC);

ALTER TABLE public.whatsapp_buyer_order_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_buyer_order_notifications FROM anon, authenticated;
GRANT ALL ON public.whatsapp_buyer_order_notifications TO service_role;

CREATE OR REPLACE FUNCTION public.claim_whatsapp_buyer_notification(_reservation_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status text;
BEGIN
  INSERT INTO public.whatsapp_buyer_order_notifications (reservation_id, status, consent_at)
  VALUES (_reservation_id, 'pending', now())
  ON CONFLICT (reservation_id) DO NOTHING;

  SELECT status
  INTO v_status
  FROM public.whatsapp_buyer_order_notifications
  WHERE reservation_id = _reservation_id
  FOR UPDATE;

  IF v_status IN ('sent', 'sending') THEN
    RETURN false;
  END IF;

  UPDATE public.whatsapp_buyer_order_notifications
  SET status = 'sending', error_message = NULL, updated_at = now()
  WHERE reservation_id = _reservation_id;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_whatsapp_buyer_notification(
  _reservation_id uuid,
  _status text,
  _message_id text DEFAULT NULL,
  _error_message text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF _status NOT IN ('sent', 'failed') THEN
    RAISE EXCEPTION 'Estado inválido para notificação WhatsApp do comprador.';
  END IF;

  UPDATE public.whatsapp_buyer_order_notifications
  SET
    status = _status,
    message_id = _message_id,
    error_message = _error_message,
    updated_at = now()
  WHERE reservation_id = _reservation_id;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_whatsapp_buyer_notification(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_whatsapp_buyer_notification(uuid) TO service_role;
REVOKE ALL ON FUNCTION public.complete_whatsapp_buyer_notification(uuid,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.complete_whatsapp_buyer_notification(uuid,text,text,text) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
