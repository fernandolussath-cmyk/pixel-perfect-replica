import { createFileRoute } from "@tanstack/react-router";
import { verifyWebhookRequest, WebhookError } from "@lovable.dev/webhooks-js";
import { z } from "zod";

export const Route = createFileRoute("/api/public/whatsapp/webhook")({
  server: { handlers: { POST: async ({ request }) => {
    const secret = process.env["WHATSAPP_API_KEY"];
    if (!secret) return new Response("Unavailable", { status: 503 });
    let payload: Record<string, unknown>;
    try {
      const verified = await verifyWebhookRequest({ req: request, secret, maxBodyBytes: 4 * 1024 * 1024 });
      payload = z.object({ entry: z.array(z.record(z.unknown())).min(1) }).passthrough().parse(verified.payload);
    } catch (error) {
      return new Response("Invalid webhook", { status: error instanceof WebhookError ? 401 : 400 });
    }
    const deliveryId = request.headers.get("x-lovable-delivery");
    const event = request.headers.get("x-lovable-event");
    if (!deliveryId || !event || deliveryId.length > 250 || event.length > 100) return new Response("Invalid headers", { status: 400 });
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const inserted = await supabaseAdmin.from("whatsapp_webhook_events").upsert({
        delivery_id: deliveryId, event, payload: payload as any,
      }, { onConflict: "delivery_id", ignoreDuplicates: true });
      if (inserted.error) throw new Error(inserted.error.message);
      const row = await supabaseAdmin.from("whatsapp_webhook_events").select("id,processed_at").eq("delivery_id", deliveryId).single();
      if (row.error) throw new Error(row.error.message);
      if (!row.data.processed_at) {
        const processed = await supabaseAdmin.rpc("process_whatsapp_webhook_event", { _id: row.data.id });
        if (processed.error) throw new Error(processed.error.message);
      }
      const { recoverWhatsAppCallbacks, sendPendingBuyerConfirmations } = await import("@/lib/whatsapp-buyer.server");
      await recoverWhatsAppCallbacks();
      if (event === "whatsapp.template_status") {
        // Pending sends remain durable if Meta is unavailable; future checkouts resume them.
        try { await sendPendingBuyerConfirmations(1); } catch { /* durable pending rows, no blind resend */ }
      }
      return new Response("ok");
    } catch (error) {
      console.error("WhatsApp callback storage/processing failed:", error instanceof Error ? error.message : "unknown");
      return new Response("Processing failed", { status: 503 });
    }
  } } },
});