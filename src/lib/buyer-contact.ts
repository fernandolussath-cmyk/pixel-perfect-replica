import { z } from "zod";
import { normalizeRecoveryPhone } from "./seller-recovery";

// Reuse the existing Angola rules without changing authentication or legacy rows.
export const buyerPrimaryPhoneSchema = z.string().trim().max(40)
  .refine((value) => Boolean(normalizeRecoveryPhone(value)), "Indica um WhatsApp / telefone principal angolano válido.")
  .transform(normalizeRecoveryPhone);

export const buyerAlternatePhoneSchema = z.string().trim().max(40).nullish()
  .refine((value) => !value || Boolean(normalizeRecoveryPhone(value)), "Indica um telefone alternativo angolano válido.")
  .transform((value) => value ? normalizeRecoveryPhone(value) : null);

export const buyerContactSchema = z.object({
  buyerPhone: buyerPrimaryPhoneSchema,
  buyerAlternatePhone: buyerAlternatePhoneSchema,
});

export type BuyerOrderContact = {
  buyer_phone?: string | null;
  buyer_alternate_phone?: string | null;
};

export function buyerContactNumbers(contact: BuyerOrderContact) {
  return [
    ...(contact.buyer_phone ? [{ kind: "primary" as const, phone: contact.buyer_phone }] : []),
    ...(contact.buyer_alternate_phone ? [{ kind: "alternate" as const, phone: contact.buyer_alternate_phone }] : []),
  ];
}