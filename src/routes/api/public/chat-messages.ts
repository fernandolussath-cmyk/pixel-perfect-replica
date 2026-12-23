import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";

const Message = z.object({ id: z.string(), mine: z.boolean(), body: z.string(), createdAt: z.string() });

export const Route = createFileRoute("/api/public/chat-messages")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMessages",
        summary: "One conversation's messages, oldest first; reading them marks the other person's messages as read.",
        input: z.object({ conversationId: z.uuid() }),
        output: z.object({ messages: z.array(Message), otherOnline: z.boolean() }),
        handler: async ({ input, supabase, userId }) => {
          // Row-level security answers only for a conversation the caller takes part in.
          const { data: conversation, error: conversationError } = await supabase
            .from("chat_conversations")
            .select("customer_user_id, recipient_user_id")
            .eq("id", input.conversationId)
            .maybeSingle();
          if (conversationError) throw conversationError;
          if (!conversation) throw apiError(404, "Conversa não encontrada.");
          const otherId = conversation.customer_user_id === userId ? conversation.recipient_user_id : conversation.customer_user_id;

          const [messages, presence] = await Promise.all([
            supabase.from("chat_messages").select("id, sender_user_id, body, created_at").eq("conversation_id", input.conversationId).order("created_at", { ascending: false }).limit(200),
            supabase.from("chat_presence").select("available, last_seen_at").eq("user_id", otherId).maybeSingle(),
            supabase.from("chat_presence").upsert({ user_id: userId, available: true, last_seen_at: new Date().toISOString() }),
            supabase.from("chat_messages").update({ read_at: new Date().toISOString() }).eq("conversation_id", input.conversationId).neq("sender_user_id", userId).is("read_at", null),
          ]);
          if (messages.error) throw messages.error;
          const seen = presence.data?.last_seen_at ? new Date(presence.data.last_seen_at).getTime() : 0;
          return {
            messages: messages.data.reverse().map((row) => ({ id: row.id, mine: row.sender_user_id === userId, body: row.body, createdAt: row.created_at })),
            otherOnline: Boolean(presence.data?.available) && Date.now() - seen < 120000,
          };
        },
      }),
      apiPost({
        name: "sendMessage",
        summary: "Send a message in one of the caller's conversations and alert the other person.",
        input: z.object({ conversationId: z.uuid(), body: z.string().trim().min(1).max(2000) }),
        output: Message,
        handler: async ({ input, supabase, userId }) => {
          const { data: conversation, error: conversationError } = await supabase
            .from("chat_conversations")
            .select("customer_user_id, recipient_user_id")
            .eq("id", input.conversationId)
            .maybeSingle();
          if (conversationError) throw conversationError;
          if (!conversation) throw apiError(404, "Conversa não encontrada.");
          const { data, error } = await supabase
            .from("chat_messages")
            .insert({ conversation_id: input.conversationId, sender_user_id: userId, body: input.body })
            .select("id, body, created_at")
            .single();
          if (error) throw error;
          try {
            // The same alert the website sends; a failed alert never fails the message.
            const otherId = conversation.customer_user_id === userId ? conversation.recipient_user_id : conversation.customer_user_id;
            const { data: profile } = await supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle();
            const { pushEvents } = await import("@/lib/push.server");
            await pushEvents.chatMessage(otherId, profile?.full_name || "um utilizador", input.body, input.conversationId);
          } catch (pushError) {
            console.error("Chat alert failed:", pushError);
          }
          return { id: data.id, mine: true, body: data.body, createdAt: data.created_at };
        },
      }),
    ),
  },
});
