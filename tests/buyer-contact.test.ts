import { describe, expect, it } from "bun:test";
import { buyerContactSchema, buyerContactNumbers } from "../src/lib/buyer-contact";
import { customerTemplateBody } from "../src/lib/whatsapp-order.rules";

describe("buyer checkout contact phones", () => {
  it("requires a valid primary Angola phone", () => {
    for (const buyerPhone of ["", " ", "123", "+351923456789", "abc923456789", "9234567890"]) {
      expect(buyerContactSchema.safeParse({ buyerPhone }).success).toBe(false);
    }
    expect(buyerContactSchema.parse({ buyerPhone: "923 456 789" }).buyerPhone).toBe("244923456789");
  });
  it("allows omitted, empty and null alternate phones for existing behavior", () => {
    for (const input of [{ buyerPhone: "923456789" }, { buyerPhone: "923456789", buyerAlternatePhone: "" }, { buyerPhone: "923456789", buyerAlternatePhone: " " }, { buyerPhone: "923456789", buyerAlternatePhone: null }]) {
      expect(buyerContactSchema.parse(input).buyerAlternatePhone).toBeNull();
    }
  });
  it("allows the same number in both fields, including different input formats", () => {
    expect(buyerContactSchema.parse({ buyerPhone: "923 456 789", buyerAlternatePhone: "00244 923 456 789" }))
      .toEqual({ buyerPhone: "244923456789", buyerAlternatePhone: "244923456789" });
  });
  it("validates and normalizes every provided alternate", () => {
    for (const buyerAlternatePhone of ["123", "+351923456789", "abc923456789", "244823456789"]) {
      expect(buyerContactSchema.safeParse({ buyerPhone: "923456789", buyerAlternatePhone }).success).toBe(false);
    }
    expect(buyerContactSchema.parse({ buyerPhone: "+244 923 456 789", buyerAlternatePhone: "(924) 456-789" }).buyerAlternatePhone).toBe("244924456789");
  });
  it("makes both persisted contacts available to the details view without deduplicating", () => {
    expect(buyerContactNumbers({ buyer_phone: "244923456789", buyer_alternate_phone: "244924456789" }))
      .toEqual([{ kind: "primary", phone: "244923456789" }, { kind: "alternate", phone: "244924456789" }]);
    expect(buyerContactNumbers({ buyer_phone: "244923456789", buyer_alternate_phone: "244923456789" })).toHaveLength(2);
  });
  it("handles legacy null or missing alternate contacts gracefully", () => {
    expect(buyerContactNumbers({ buyer_phone: "923 456 789", buyer_alternate_phone: null }))
      .toEqual([{ kind: "primary", phone: "923 456 789" }]);
    expect(buyerContactNumbers({ buyer_phone: null })).toEqual([]);
  });
  it("keeps the WhatsApp recipient on the primary phone only", () => {
    const contacts = buyerContactSchema.parse({ buyerPhone: "923456789", buyerAlternatePhone: "924456789" });
    const message = customerTemplateBody(contacts.buyerPhone, "Teste", "BB-TEST");
    expect(message.to).toBe("244923456789");
    expect(message.to).not.toBe(contacts.buyerAlternatePhone);
  });
});