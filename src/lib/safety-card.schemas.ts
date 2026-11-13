import { z } from "zod";

export const safetyStates = [
  "ACTIVO",
  "EXPIRADO",
  "BLOQUEADO",
  "REVOGADO",
  "SUBSTITUÍDO",
  "NÃO ENCONTRADO",
] as const;
export const publicCardSchema = z.object({
  status: z.enum(safetyStates),
  name: z.string().nullable().optional(),
  category: z.enum(["passageiro", "motorista"]).optional(),
  municipality: z.string().nullable().optional(),
  public_code: z.string().optional(),
  issued_at: z.string().optional(),
  expires_at: z.string().optional(),
  vehicle_make: z.string().nullable().optional(),
  vehicle_model: z.string().nullable().optional(),
  vehicle_color: z.string().nullable().optional(),
  vehicle_plate: z.string().nullable().optional(),
});
export const ownerCardSchema = publicCardSchema.extend({
  token: z.string().regex(/^[a-f0-9]{64}$/),
});
export const adminDataSchema = z.object({
  cards: z.array(publicCardSchema.extend({ id: z.string().uuid(), token: z.string().regex(/^[a-f0-9]{64}$/).optional() })),
  holders: z.array(
    z.object({
      holder_id: z.string().uuid(),
      name: z.string(),
      municipality: z.string(),
      category: z.enum(["passageiro", "motorista"]),
    }),
  ),
  events: z.array(
    z.object({ card_id: z.string().uuid(), event: z.string(), created_at: z.string() }),
  ),
});
export const manageCardSchema = z
  .object({
    action: z.enum(["emitir", "renovar", "bloquear", "revogar"]),
    category: z.enum(["passageiro", "motorista"]).optional(),
    holder: z.string().uuid().optional(),
    card: z.string().uuid().optional(),
  })
  .refine(
    (v) => (v.action === "emitir" ? Boolean(v.category && v.holder) : Boolean(v.card)),
    "Titular ou cartão necessário",
  );
export type PublicSafetyCard = z.infer<typeof publicCardSchema>;
export type OwnerSafetyCard = z.infer<typeof ownerCardSchema>;
