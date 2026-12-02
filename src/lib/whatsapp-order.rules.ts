export const CUSTOMER_ORDER_TEMPLATE = "bazar_encomenda_registada";
export const CUSTOMER_ORDER_LANGUAGE = "pt_PT";

const ORDER_TRACKING_URL = "https://bazardo-bieang.lovable.app/acompanhar-encomenda";

export function normalizeCustomerWhatsApp(value: string): string {
  const digits = value.replace(/\D/g, "").replace(/^00/, "");
  const result = digits.length === 9 && digits.startsWith("9") ? `244${digits}` : digits;
  return /^[1-9]\d{7,14}$/.test(result) ? result : "";
}

export function customerConfirmationAllowed(consent: boolean, reservationId: unknown): boolean {
  return consent === true && typeof reservationId === "string" && /^[a-f\d-]{36}$/i.test(reservationId);
}

export function customerTemplateBody(recipient: string, buyerName: string, orderCode: string) {
  const trackingDetails = [
    `Código de acompanhamento: ${orderCode}`,
    "",
    "O vendedor entrará em contacto consigo para dar seguimento à sua encomenda.",
    "",
    "Para acompanhar o estado da encomenda, aceda à ligação abaixo:",
    ORDER_TRACKING_URL,
    "",
    "Na página, introduza o código de acompanhamento e o número de telefone utilizado na compra.",
  ].join("\n");

  return {
    messaging_product: "whatsapp", to: recipient, type: "template",
    template: {
      name: CUSTOMER_ORDER_TEMPLATE, language: { code: CUSTOMER_ORDER_LANGUAGE },
      components: [{ type: "body", parameters: [
        { type: "text", text: buyerName },
        { type: "text", text: trackingDetails },
      ] }],
    },
  };
}
