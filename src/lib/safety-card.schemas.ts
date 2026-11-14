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
export const manualHolderSchema = z.object({
  id: z.string().uuid(),
  category: z.enum(["passageiro", "motorista"]),
  name: z.string(),
  bi_number: z.string(),
  province: z.string(),
  municipality: z.string(),
  phone: z.string().nullable(),
  vehicle_type: z.string().nullable(),
  vehicle_make: z.string().nullable(),
  vehicle_model: z.string().nullable(),
  vehicle_color: z.string().nullable(),
  vehicle_plate: z.string().nullable(),
  status: z.enum(["activo", "suspenso"]),
  identity_verified_at: z.string().nullable(),
  documents_verified_at: z.string().nullable(),
  approved_at: z.string().nullable(),
  created_at: z.string(),
});
export const adminDataSchema = z.object({
  cards: z.array(
    publicCardSchema.extend({
      id: z.string().uuid(),
      token: z.string().regex(/^[a-f0-9]{64}$/).optional(),
      holder_source: z.enum(["conta", "presencial"]).optional().default("conta"),
      holder_id: z.string().uuid().optional(),
    }),
  ),
  holders: z.array(
    z.object({
      holder_id: z.string().uuid(),
      name: z.string(),
      municipality: z.string(),
      category: z.enum(["passageiro", "motorista"]),
    }),
  ),
  manual_holders: z.array(manualHolderSchema).optional().default([]),
  events: z.array(
    z.object({ card_id: z.string().uuid(), event: z.string(), created_at: z.string() }),
  ),
});
export const manageCardSchema = z
  .object({
    action: z.enum(["emitir", "emitir_presencial", "renovar", "bloquear", "revogar"]),
    category: z.enum(["passageiro", "motorista"]).optional(),
    holder: z.string().uuid().optional(),
    card: z.string().uuid().optional(),
  })
  .refine(
    (v) => v.action === "emitir"
        ? Boolean(v.category && v.holder)
        : v.action === "emitir_presencial"
          ? Boolean(v.holder)
          : Boolean(v.card),
    "Titular ou cartão necessário",
  );
export type PublicSafetyCard = z.infer<typeof publicCardSchema>;
export type OwnerSafetyCard = z.infer<typeof ownerCardSchema>;

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
export const manualHolderInputSchema = z
  .object({
    category: z.enum(["passageiro", "motorista"]),
    fullName: text(3, 120),
    biNumber: z
      .string()
      .transform((v) => v.replace(/\s/g, "").toUpperCase())
      .pipe(z.string().regex(/^[A-Z0-9]{6,20}$/, "Número de BI inválido")),
    province: text(2, 80),
    municipality: text(2, 80),
    phone: z
      .string()
      .trim()
      .max(20)
      .refine((v) => v === "" || /^\+?[0-9 ]{7,20}$/.test(v), "Telefone inválido")
      .optional()
      .default(""),
    identityConfirmed: z.literal(true, { errorMap: () => ({ message: "Confirma a conferência presencial do BI original" }) }),
    vehicleType: z.string().trim().max(40).optional().default(""),
    vehicleMake: z.string().trim().max(60).optional().default(""),
    vehicleModel: z.string().trim().max(60).optional().default(""),
    vehicleColor: z.string().trim().max(40).optional().default(""),
    vehiclePlate: z.string().trim().max(20).optional().default(""),
    documentsConfirmed: z.boolean().optional().default(false),
    approved: z.boolean().optional().default(false),
  })
  .superRefine((v, ctx) => {
    if (v.category !== "motorista") return;
    for (const key of ["vehicleType", "vehicleMake", "vehicleModel", "vehicleColor", "vehiclePlate"] as const)
      if (!v[key]) ctx.addIssue({ code: "custom", path: [key], message: "Dados do veículo obrigatórios" });
    if (!v.documentsConfirmed || !v.approved)
      ctx.addIssue({ code: "custom", path: ["approved"], message: "Motorista exige documentação conferida e aprovação" });
  });
export type ManageCardInput = z.input<typeof manageCardSchema>;
export type ManualHolder = z.infer<typeof manualHolderSchema>;
export type ManualHolderInput = z.input<typeof manualHolderInputSchema>;
