import { CUSTOMER_ORDER_LANGUAGE, CUSTOMER_ORDER_TEMPLATE, customerTemplateBody, normalizeCustomerWhatsApp, customerConfirmationAllowed } from "./whatsapp-order.rules";

// Credentials are read per request, never at module scope on the Worker.
async function gateway(path: string, body?: object): Promise<Record<string, any>> {
  const key = process.env["WHATSAPP_API_KEY"];
  const auth = process.env["LOVABLE_API_KEY"];
  if (!key || !auth) throw new Error("WhatsApp Business não está configurado.");
  const response = await fetch(`https://connector-gateway.lovable.dev/whatsapp/${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${auth}`, "X-Connection-Api-Key": key, "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(1800),
  });
  const raw = await response.text();
  if (!response.ok) {
    // Do not log request bodies, recipient numbers, or credentials.
    throw new Error(`WhatsApp [${response.status}]: ${raw}`);
  }
  const result = JSON.parse(raw);
  if (result.error) throw new Error(`WhatsApp [${response.status}]: ${raw}`);
  return result;
}

async function database() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export async function recoverWhatsAppCallbacks() {
  const db = await database();
  const { data, error } = await db.from("whatsapp_webhook_events").select("id")
    .is("processed_at", null).lte("retry_at", new Date().toISOString()).order("retry_at").limit(3);
  if (error) throw new Error(error.message);
  for (const row of data ?? []) {
    const { error: processingError } = await db.rpc("process_whatsapp_webhook_event", { _id: row.id });
    if (processingError) {
      const result = await db.from("whatsapp_webhook_events").update({
        processing_error: processingError.message, retry_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      }).eq("id", row.id);
      if (result.error) throw new Error(result.error.message);
      throw new Error(processingError.message);
    }
  }
}

// No blind retry of ambiguous sends. Only unsent pending rows are claimed.
// Pending template/outage work resumes on subsequent checkouts or approval callbacks.
export async function sendPendingBuyerConfirmations(limit = 2): Promise<number> {
  const db = await database();
  const pending = await db.from("whatsapp_customer_messages").select("id").eq("status", "pending").limit(1);
  if (pending.error) throw new Error(pending.error.message);
  if (!pending.data?.length) return 0;
  const templates = await gateway("message_templates?fields=name,status,language,components&limit=100");
  const approved = (templates['data'] ?? []).some((t: any) => t.name === CUSTOMER_ORDER_TEMPLATE && t.language === CUSTOMER_ORDER_LANGUAGE && t.status === "APPROVED");
  if (!approved) return 0;
  const claimed = await db.rpc("claim_whatsapp_customer_messages", { _limit: limit });
  if (claimed.error) throw new Error(claimed.error.message);
  let accepted = 0;
  for (const row of claimed.data ?? []) {
    let messageId: string | undefined;
    let failure: string | undefined;
    try {
      const response = await gateway("messages", customerTemplateBody(row.recipient, row.buyer_name, row.order_code));
      messageId = response['messages']?.[0]?.id;
      if (!messageId) failure = "WhatsApp aceitou a chamada sem identificador: resultado por confirmar.";
    } catch (error) {
      failure = error instanceof Error ? error.message : "Resultado do envio por confirmar.";
    }
    const update = await db.from("whatsapp_customer_messages").update({
      status: messageId ? "accepted" : failure?.startsWith("WhatsApp [4") ? "failed" : "unknown",
      message_id: messageId ?? null, error_message: failure ?? null, updated_at: new Date().toISOString(),
    }).eq("id", row.id);
    if (update.error) throw new Error(update.error.message);
    if (messageId) {
      const reconcile = await db.rpc("reconcile_whatsapp_customer_message", { _message_id: messageId });
      if (reconcile.error) throw new Error(reconcile.error.message);
      accepted += 1;
    }
  }
  return accepted;
}

export async function queueBuyerConfirmation(data: {
  consent: boolean; recipientPhone: string; buyerName: string; reservationId?: string; trackingCodes?: string[];
}): Promise<{ sent: boolean; messageId?: string; reason?: string }> {
  if (!customerConfirmationAllowed(data.consent, data.reservationId) || !data.reservationId) return { sent: false, reason: "Reserva inválida." };
  const recipient = normalizeCustomerWhatsApp(data.recipientPhone);
  if (!recipient) return { sent: false, reason: "Número de WhatsApp inválido." };
  const db = await database();
  const queued = await db.from("whatsapp_customer_messages").upsert({
    reservation_id: data.reservationId, recipient, buyer_name: data.buyerName,
    order_code: data.trackingCodes?.filter(Boolean).join(", ") || data.reservationId,
    consent_at: new Date().toISOString(),
  }, { onConflict: "reservation_id", ignoreDuplicates: true });
  if (queued.error) throw new Error(queued.error.message);
  await recoverWhatsAppCallbacks();
  try { await sendPendingBuyerConfirmations(); }
  catch (error) { console.error("WhatsApp confirmation processing:", error instanceof Error ? error.message : "unavailable"); }
  const result = await db.from("whatsapp_customer_messages").select("status,message_id").eq("reservation_id", data.reservationId).single();
  if (result.error) throw new Error(result.error.message);
  return { sent: ["accepted", "sent", "delivered", "read"].includes(result.data.status),
    ...(result.data.message_id ? { messageId: result.data.message_id } : {}),
    ...(result.data.status === "pending" ? { reason: "Confirmação guardada; aguarda aprovação do WhatsApp ou recuperação da ligação." } : {}),
  };
}

/**
 * Sends an operational SOS notification to the Bazar emergency WhatsApp.
 * The destination can be overridden with WHATSAPP_EMERGENCY_RECIPIENT.
 * Uses the existing connected WhatsApp Business gateway; no credentials reach the client.
 */
export async function sendWhatsAppEmergencyAlert(message: string): Promise<{ messageId?: string }> {
  const recipient = normalizeCustomerWhatsApp(process.env["WHATSAPP_EMERGENCY_RECIPIENT"] || "931243054");
  if (!recipient) throw new Error("Número de WhatsApp de emergência inválido.");
  const result = await gateway("messages", {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: recipient,
    type: "text",
    text: { preview_url: false, body: message.slice(0, 4000) },
  });
  const messageId = result["messages"]?.[0]?.id;
  if (typeof messageId !== "string" || !messageId) {
    throw new Error("O WhatsApp não devolveu um identificador de mensagem; envio não confirmado.");
  }
  return { messageId };
}
