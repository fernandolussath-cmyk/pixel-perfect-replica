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
  // Keep the currently approved Meta template and its two parameters.
  // Append the website address to the existing second parameter in one line.
  const trackingCode = `${orderCode}. Para acompanhar a sua encomenda, acesse: bazardobie.shop`;

  return {
    messaging_product: "whatsapp", to: recipient, type: "template",
    template: {
      name: CUSTOMER_ORDER_TEMPLATE, language: { code: CUSTOMER_ORDER_LANGUAGE },
      components: [{ type: "body", parameters: [
        { type: "text", text: buyerName },
        { type: "text", text: trackingCode },
      ] }],
    },
  };
}
