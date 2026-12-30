import { z } from "zod";

// Both direct checkout and cart checkout retain the chosen option.
export const buyerOrderLineInput = z.object({
  productId: z.string().uuid(),
  variantId: z.string().uuid().nullable().optional(),
  quantity: z.number().int().min(1).max(100000),
  paymentMethod: z.enum(["keche", "iban", "express", "reference"]),
  affiliateCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{6,24}$/).nullable().optional(),
});