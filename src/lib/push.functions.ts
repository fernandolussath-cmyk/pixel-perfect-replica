import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

export const savePushSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      endpoint: z.string().url().max(1000),
      p256dh: z.string().min(10).max(300),
      auth: z.string().min(4).max(100),
      userAgent: z.string().max(400).optional(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    // Endpoint is unique per device; if it previously belonged to another account
    // on this device, reassign it (service role) so only the current user receives pushes.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("push_subscriptions").upsert(
      {
        user_id: context.userId,
        endpoint: data.endpoint,
        p256dh: data.p256dh,
        auth: data.auth,
        user_agent: data.userAgent ?? null,
        enabled: true,
      },
      { onConflict: "endpoint" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const removePushSubscription = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ endpoint: z.string().url().max(1000) }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("push_subscriptions")
      .delete()
      .eq("endpoint", data.endpoint)
      .eq("user_id", context.userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const sendTestPush = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { sendPushToUsers } = await import("./push.server");
    const result = await sendPushToUsers([context.userId], {
      type: "teste",
      title: "Bazar do Bié",
      body: "As notificações estão a funcionar neste dispositivo.",
      url: "/notificacoes",
    });
    return { ...result, configured: Boolean(process.env["VAPID_PRIVATE_JWK"]) };
  });

/** Called by the sender after inserting a chat message; pushes to the other participant. */
export const notifyChatMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ conversationId: z.string().uuid(), preview: z.string().trim().min(1).max(2000) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    // RLS ensures the caller participates in this conversation.
    const { data: conv } = await context.supabase
      .from("chat_conversations")
      .select("customer_user_id,recipient_user_id")
      .eq("id", data.conversationId)
      .maybeSingle();
    if (!conv) return { ok: false };
    const other = conv.customer_user_id === context.userId ? conv.recipient_user_id : conv.customer_user_id;
    const { data: profile } = await context.supabase
      .from("profiles")
      .select("full_name")
      .eq("id", context.userId)
      .maybeSingle();
    const { pushEvents } = await import("./push.server");
    await pushEvents.chatMessage(other, profile?.full_name || "um utilizador", data.preview, data.conversationId);
    return { ok: true };
  });
