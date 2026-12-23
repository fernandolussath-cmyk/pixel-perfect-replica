import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { createChatConversation, getChatInbox } from "@/lib/seller.functions";

type InboxRow = { id: string; context_type: string; last_message_at: string; other_name: string; other_online: boolean };

export const Route = createFileRoute("/api/public/chat-conversations")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listConversations",
        summary: "The signed-in user's conversations, most recent first, with the last message and how many are unread.",
        output: z.object({
          conversations: z.array(
            z.object({
              id: z.string(),
              contextType: z.string(),
              otherName: z.string(),
              otherOnline: z.boolean(),
              lastMessageAt: z.string(),
              lastMessage: z.string(),
              lastMessageMine: z.boolean(),
              unread: z.number(),
            }),
          ),
        }),
        handler: async ({ supabase, userId }) => {
          const rows = (await fromSite(() => getChatInbox())) as InboxRow[];
          const ids = rows.map((row) => row.id);
          const last = new Map<string, { body: string; mine: boolean }>();
          const unread = new Map<string, number>();
          if (ids.length) {
            // Row-level security limits these to the caller's own conversations.
            const [recent, pending] = await Promise.all([
              supabase.from("chat_messages").select("conversation_id, body, sender_user_id, created_at").in("conversation_id", ids).order("created_at", { ascending: false }).limit(300),
              supabase.from("chat_messages").select("conversation_id").in("conversation_id", ids).is("read_at", null).neq("sender_user_id", userId).limit(1000),
            ]);
            if (recent.error) throw recent.error;
            if (pending.error) throw pending.error;
            for (const message of recent.data) {
              if (!last.has(message.conversation_id)) last.set(message.conversation_id, { body: message.body, mine: message.sender_user_id === userId });
            }
            for (const message of pending.data) unread.set(message.conversation_id, (unread.get(message.conversation_id) ?? 0) + 1);
          }
          return {
            conversations: rows.map((row) => ({
              id: row.id,
              contextType: row.context_type,
              otherName: row.other_name,
              otherOnline: row.other_online === true,
              lastMessageAt: row.last_message_at,
              lastMessage: (last.get(row.id)?.body ?? "").slice(0, 140),
              lastMessageMine: last.get(row.id)?.mine ?? false,
              unread: unread.get(row.id) ?? 0,
            })),
          };
        },
      }),
      apiPost({
        name: "openConversation",
        summary: "Open, or return, the caller's conversation with a seller or driver about one product, service or ride.",
        input: z.object({ contextType: z.enum(["produto", "servico", "mototaxi"]), contextId: z.uuid(), recipientId: z.uuid() }),
        output: z.object({ id: z.string() }),
        handler: async ({ input }) => {
          const conversation = await fromSite(() => createChatConversation({ data: input }));
          return { id: conversation.id };
        },
      }),
    ),
  },
});
