BEGIN;

CREATE TABLE IF NOT EXISTS public.chat_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  context_type text NOT NULL CHECK (context_type IN ('produto','servico','mototaxi')),
  context_id uuid NOT NULL,
  customer_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  recipient_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','fechada')),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (context_type, context_id, customer_user_id, recipient_user_id)
);

CREATE INDEX IF NOT EXISTS chat_conversations_customer_idx ON public.chat_conversations(customer_user_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS chat_conversations_recipient_idx ON public.chat_conversations(recipient_user_id, last_message_at DESC);

CREATE TABLE IF NOT EXISTS public.chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.chat_conversations(id) ON DELETE CASCADE,
  sender_user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);

CREATE INDEX IF NOT EXISTS chat_messages_conversation_idx ON public.chat_messages(conversation_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.chat_presence (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  available boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.chat_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_presence ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE ON public.chat_conversations TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.chat_messages TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.chat_presence TO authenticated;

DROP POLICY IF EXISTS "chat participants read conversations" ON public.chat_conversations;
CREATE POLICY "chat participants read conversations"
ON public.chat_conversations FOR SELECT TO authenticated
USING (customer_user_id = auth.uid() OR recipient_user_id = auth.uid());

DROP POLICY IF EXISTS "chat participants create conversations" ON public.chat_conversations;
CREATE POLICY "chat participants create conversations"
ON public.chat_conversations FOR INSERT TO authenticated
WITH CHECK (customer_user_id = auth.uid() OR recipient_user_id = auth.uid());

DROP POLICY IF EXISTS "chat participants update conversations" ON public.chat_conversations;
CREATE POLICY "chat participants update conversations"
ON public.chat_conversations FOR UPDATE TO authenticated
USING (customer_user_id = auth.uid() OR recipient_user_id = auth.uid())
WITH CHECK (customer_user_id = auth.uid() OR recipient_user_id = auth.uid());

DROP POLICY IF EXISTS "chat participants read messages" ON public.chat_messages;
CREATE POLICY "chat participants read messages"
ON public.chat_messages FOR SELECT TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.chat_conversations c
  WHERE c.id = conversation_id
    AND (c.customer_user_id = auth.uid() OR c.recipient_user_id = auth.uid())
));

DROP POLICY IF EXISTS "chat participants send messages" ON public.chat_messages;
CREATE POLICY "chat participants send messages"
ON public.chat_messages FOR INSERT TO authenticated
WITH CHECK (
  sender_user_id = auth.uid()
  AND EXISTS (
    SELECT 1 FROM public.chat_conversations c
    WHERE c.id = conversation_id
      AND (c.customer_user_id = auth.uid() OR c.recipient_user_id = auth.uid())
      AND c.status = 'aberta'
  )
);

DROP POLICY IF EXISTS "chat participants update messages" ON public.chat_messages;
CREATE POLICY "chat participants update messages"
ON public.chat_messages FOR UPDATE TO authenticated
USING (EXISTS (
  SELECT 1 FROM public.chat_conversations c
  WHERE c.id = conversation_id
    AND (c.customer_user_id = auth.uid() OR c.recipient_user_id = auth.uid())
))
WITH CHECK (EXISTS (
  SELECT 1 FROM public.chat_conversations c
  WHERE c.id = conversation_id
    AND (c.customer_user_id = auth.uid() OR c.recipient_user_id = auth.uid())
));

DROP POLICY IF EXISTS "chat presence read" ON public.chat_presence;
CREATE POLICY "chat presence read"
ON public.chat_presence FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "chat presence own write" ON public.chat_presence;
CREATE POLICY "chat presence own write"
ON public.chat_presence FOR ALL TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

DO $
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chat_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chat_presence'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_presence;
  END IF;
END $;

CREATE OR REPLACE FUNCTION public.touch_chat_message()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.chat_conversations
  SET last_message_at = NEW.created_at
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS chat_message_touch_conversation ON public.chat_messages;
CREATE TRIGGER chat_message_touch_conversation
AFTER INSERT ON public.chat_messages
FOR EACH ROW EXECUTE FUNCTION public.touch_chat_message();

NOTIFY pgrst, 'reload schema';
COMMIT;
