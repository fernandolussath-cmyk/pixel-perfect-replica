export type WhatsAppOrderNotification = {
  recipientPhone: string;
  productName: string;
  buyerName: string;
  buyerPhone: string;
  quantity: number;
  totalKz: number;
  buyerAddress: string;
  publicLandmarks: string;
  paymentMethod: string;
  reservationId?: string;
  trackingCode?: string;
  onlinePaymentConfirmed?: boolean;
};

function normalizeWhatsAppNumber(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("244")) return digits;
  if (digits.length === 9 && digits.startsWith("9")) return `244${digits}`;
  return digits;
}

function text(value: unknown): string {
  return String(value ?? "").trim();
}

export async function sendWhatsAppOrderNotification(
  data: WhatsAppOrderNotification,
): Promise<{ sent: boolean; messageId?: string; reason?: string }> {
  const accessToken = process.env["WHATSAPP_ACCESS_TOKEN"];
  const phoneNumberId = process.env["WHATSAPP_PHONE_NUMBER_ID"];
  const apiVersion = process.env["WHATSAPP_API_VERSION"] || "v27.0";
  const templateName = process.env["WHATSAPP_ORDER_TEMPLATE_NAME"];
  const templateLanguage = process.env["WHATSAPP_ORDER_TEMPLATE_LANGUAGE"] || "pt_PT";

  const recipient = normalizeWhatsAppNumber(data.recipientPhone);
  if (!accessToken || !phoneNumberId) {
    return { sent: false, reason: "WhatsApp Business Cloud API ainda não está configurado no servidor." };
  }
  if (!templateName) {
    return { sent: false, reason: "O template aprovado de notificação ao vendedor ainda não está configurado no servidor." };
  }
  if (!recipient) {
    return { sent: false, reason: "O vendedor não tem um número de WhatsApp válido." };
  }
  if (!data.reservationId) {
    return { sent: false, reason: "O pedido não tem um identificador de reserva para proteger contra mensagens duplicadas." };
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: claimed, error: claimError } = await (supabaseAdmin as any).rpc(
    "claim_whatsapp_order_notification",
    { _reservation_id: data.reservationId },
  );
  if (claimError) throw new Error(claimError.message || "Não foi possível preparar a notificação WhatsApp.");
  if (!claimed) {
    return { sent: false, reason: "A notificação WhatsApp deste pedido já foi processada ou está a ser enviada." };
  }

  const paymentLabel = data.onlinePaymentConfirmed
    ? "Stripe — pagamento online confirmado"
    : data.paymentMethod === "keche"
      ? "Keche"
      : data.paymentMethod === "iban"
        ? "Transferência bancária"
        : data.paymentMethod === "express"
          ? "Multicaixa Express"
          : text(data.paymentMethod);

  const parameters = [
    data.productName,
    data.buyerName,
    data.buyerPhone,
    String(data.quantity),
    `${data.totalKz.toLocaleString("pt-PT")} Kz`,
    data.buyerAddress,
    data.publicLandmarks,
    paymentLabel,
    data.trackingCode || data.reservationId || "—",
  ].map((value) => ({ type: "text", text: text(value) }));

  const response = await fetch(
    `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: recipient,
        type: "template",
        template: {
          name: templateName,
          language: { code: templateLanguage },
          components: [
            {
              type: "body",
              parameters,
            },
          ],
        },
      }),
    },
  );

  const result = (await response.json()) as {
    messages?: Array<{ id?: string }>;
    error?: { message?: string; code?: number; error_data?: { details?: string } };
  };

  if (!response.ok) {
    const detail = result.error?.error_data?.details || result.error?.message || `HTTP ${response.status}`;
    await (supabaseAdmin as any).rpc("complete_whatsapp_order_notification", {
      _reservation_id: data.reservationId,
      _status: "failed",
      _message_id: null,
      _error_message: detail,
    });
    throw new Error(`WhatsApp Business: ${detail}`);
  }

  const messageId = result.messages?.[0]?.id;
  await (supabaseAdmin as any).rpc("complete_whatsapp_order_notification", {
    _reservation_id: data.reservationId,
    _status: "sent",
    _message_id: messageId || null,
    _error_message: null,
  });

  return {
    sent: true,
    ...(messageId ? { messageId } : {}),
  };
}

export type WhatsAppBuyerConfirmation = {
  recipientPhone: string;
  buyerName: string;
  itemsSummary: string;
  totalKz: number;
  sellerName: string;
  buyerAddress: string;
  reservationId?: string;
  trackingCodes?: string[];
};

export async function sendWhatsAppBuyerConfirmation(
  data: WhatsAppBuyerConfirmation,
): Promise<{ sent: boolean; messageId?: string; reason?: string }> {
  const accessToken = process.env["WHATSAPP_ACCESS_TOKEN"];
  const phoneNumberId = process.env["WHATSAPP_PHONE_NUMBER_ID"];
  const apiVersion = process.env["WHATSAPP_API_VERSION"] || "v27.0";
  const templateName = process.env["WHATSAPP_BUYER_TEMPLATE_NAME"] || "jaspers_market_order_confirmation_v1";
  const templateLanguage = process.env["WHATSAPP_BUYER_TEMPLATE_LANGUAGE"] || "en_US";

  const recipient = normalizeWhatsAppNumber(data.recipientPhone);
  if (!accessToken || !phoneNumberId) {
    return { sent: false, reason: "WhatsApp Business Cloud API ainda não está configurado no servidor." };
  }
  if (!recipient) {
    return { sent: false, reason: "O comprador não tem um número de WhatsApp válido." };
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: claimed, error: claimError } = await (supabaseAdmin as any).rpc(
    "claim_whatsapp_buyer_notification",
    { _reservation_id: data.reservationId },
  );
  if (claimError) throw new Error(claimError.message || "Não foi possível preparar a confirmação WhatsApp do comprador.");
  if (!claimed) {
    return { sent: false, reason: "A confirmação WhatsApp deste pedido já foi processada ou está a ser enviada." };
  }

  // Template jaspers_market_order_confirmation_v1: {{1}} buyer name, {{2}} order number, {{3}} estimated delivery.
  // The checkout currently has no reliable delivery estimate, so state that it will be confirmed.
  const parameters = [
    data.buyerName,
    data.trackingCodes?.join(", ") || data.reservationId || "—",
    "To be confirmed",
  ].map((value) => ({ type: "text", text: text(value) }));

  try {
    const response = await fetch(
      `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: recipient,
          type: "template",
          template: {
            name: templateName,
            language: { code: templateLanguage },
            components: [{ type: "body", parameters }],
          },
        }),
      },
    );

    const result = (await response.json()) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string; error_data?: { details?: string } };
    };

    if (!response.ok) {
      const detail = result.error?.error_data?.details || result.error?.message || `HTTP ${response.status}`;
      await (supabaseAdmin as any).rpc("complete_whatsapp_buyer_notification", {
        _reservation_id: data.reservationId,
        _status: "failed",
        _message_id: null,
        _error_message: detail,
      });
      throw new Error(`WhatsApp Business (comprador): ${detail}`);
    }

    const messageId = result.messages?.[0]?.id;
    await (supabaseAdmin as any).rpc("complete_whatsapp_buyer_notification", {
      _reservation_id: data.reservationId,
      _status: "sent",
      _message_id: messageId || null,
      _error_message: null,
    });
    return { sent: true, ...(messageId ? { messageId } : {}) };
  } catch (error) {
    await (supabaseAdmin as any).rpc("complete_whatsapp_buyer_notification", {
      _reservation_id: data.reservationId,
      _status: "failed",
      _message_id: null,
      _error_message: error instanceof Error ? error.message : "Erro desconhecido ao enviar WhatsApp.",
    });
    throw error;
  }
}

