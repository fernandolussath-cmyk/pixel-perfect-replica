import { describe, it, expect } from "bun:test";
import { customerConfirmationAllowed, normalizeCustomerWhatsApp, customerTemplateBody } from "../src/lib/whatsapp-order.rules";

const reservation = "dd019918-12a3-4e89-8d61-d65177d6ca98";
describe("buyer order confirmations", () => {
  it("never authorizes a message without customer opt-in", () => {
    expect(customerConfirmationAllowed(false, reservation)).toBe(false);
    expect(customerConfirmationAllowed(true, reservation)).toBe(true);
  });
  it("never authorizes a message without a successful reservation id", () => {
    expect(customerConfirmationAllowed(true, null)).toBe(false);
    expect(customerConfirmationAllowed(true, "")).toBe(false);
  });
  it("normalizes Angolan WhatsApp phone formats", () => {
    expect(normalizeCustomerWhatsApp("931 243 054")).toBe("244931243054");
    expect(normalizeCustomerWhatsApp("+244 931 243 054")).toBe("244931243054");
    expect(normalizeCustomerWhatsApp("00244 931 243 054")).toBe("244931243054");
    expect(normalizeCustomerWhatsApp("invalid")).toBe("");
  });
  it("sends only a Portuguese utility template with customer and order parameters", () => {
    const body = customerTemplateBody("244931243054", "Teste", "BB-TEST");
    expect(body.type).toBe("template");
    expect(body.template.language.code).toBe("pt_PT");
    const parameters = body.template.components[0]?.parameters;
    expect(parameters?.[0]).toEqual({ type: "text", text: "Teste" });
    expect(parameters?.[1]?.type).toBe("text");
    expect(parameters?.[1]?.text).toContain("BB-TEST");
    expect(parameters?.[1]?.text).toContain("Para acompanhar a sua encomenda, acesse: bazardobie.shop");
    expect(parameters?.[1]?.text).not.toMatch(/[\\n\\r\\t]/);
    expect(parameters).toHaveLength(2);
  });
});
