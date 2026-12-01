export const CUSTOMER_ORDER_TEMPLATE = "bazar_encomenda_registada";
export const CUSTOMER_ORDER_LANGUAGE = "pt_PT";

export function normalizeCustomerWhatsApp(value: string): string {
  const digits = value.replace(/\D/g, "").replace(/^00/, "");
  const result = digits.length === 9 && digits.startsWith("9") ? `244${digits}` : digits;
  return /^[1-9]\d{7,14}$/.test(result) ? result : "";
}

export function customerConfirmationAllowed(consent: boolean, reservationId: unknown): boolean {
  return consent === true && typeof reservationId === "string" && /^[a-f\d-]{36}$/i.test(reservationId);
}

export function customerTemplateBody(recipient: string, buyerName: string, orderCode: string) {
  return {
    messaging_product: "whatsapp", to: recipient, type: "template",
    template: {
      name: CUSTOMER_ORDER_TEMPLATE, language: { code: CUSTOMER_ORDER_LANGUAGE },
      components: [{ type: "body", parameters: [buyerName, orderCode].map(text => ({ type: "text", text })) }],
    },
  };
}