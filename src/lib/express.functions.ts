import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function assertAdmin(context: { supabase: any; userId: string }) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: roleData, error: roleError } = await supabaseAdmin.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (roleError) throw new Error(roleError.message);
  if (roleData) return;

  const { data: authData, error: authError } = await supabaseAdmin.auth.admin.getUserById(context.userId);
  if (authError) throw new Error(authError.message);

  const currentEmail = String(authData.user?.email ?? "").trim().toLowerCase();
  if (!currentEmail) throw new Error("A conta autenticada não possui e-mail.");

  const { data: settings, error: settingsError } = await supabaseAdmin
    .from("site_settings")
    .select("admin_email")
    .eq("id", true)
    .maybeSingle();
  if (settingsError) throw new Error(settingsError.message);

  const configuredEmail = String(settings?.admin_email ?? "").trim().toLowerCase();
  if (configuredEmail && currentEmail === configuredEmail) return;

  throw new Error("Apenas o administrador pode executar esta ação.");
}

const externalInput = z.object({
  senderName: z.string().trim().min(2).max(120),
  senderPhone: z.string().trim().min(6).max(40),
  pickupAddress: z.string().trim().min(3).max(240),
  pickupReference: z.string().trim().max(240).default(""),
  recipientName: z.string().trim().min(2).max(120),
  recipientPhone: z.string().trim().min(6).max(40),
  deliveryAddress: z.string().trim().min(3).max(240),
  deliveryReference: z.string().trim().max(240).default(""),
  packageType: z.string().trim().min(2).max(80).default("Encomenda"),
  packageDescription: z.string().trim().max(500).default(""),
  packageQuantity: z.number().int().min(1).max(10000),
  packageWeight: z.string().trim().max(80).default(""),
  packageSize: z.string().trim().max(80).default(""),
  notes: z.string().trim().max(1000).default(""),
  destinationZoneId: z.string().uuid().nullable(),
  originZoneId: z.string().uuid().nullable(),
  paymentMethod: z.string().trim().max(80).default("Pagamento no ato da entrega"),
});

export const createExternalExpressDelivery = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => externalInput.parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await (supabaseAdmin as any).rpc("create_external_express_delivery", {
      _sender_name: data.senderName,
      _sender_phone: data.senderPhone,
      _pickup_address: data.pickupAddress,
      _pickup_reference: data.pickupReference,
      _recipient_name: data.recipientName,
      _recipient_phone: data.recipientPhone,
      _delivery_address: data.deliveryAddress,
      _delivery_reference: data.deliveryReference,
      _package_type: data.packageType,
      _package_description: data.packageDescription,
      _package_quantity: data.packageQuantity,
      _package_weight: data.packageWeight,
      _package_size: data.packageSize,
      _notes: data.notes,
      _destination_zone_id: data.destinationZoneId,
      _origin_zone_id: data.originZoneId,
      _payment_method: data.paymentMethod,
    });
    if (error) throw new Error(error.message);
    const row = Array.isArray(result) ? result[0] : result;
    if (!row?.tracking_code) throw new Error("A solicitação foi criada sem código de rastreio.");
    return row;
  });

const marketplaceInput = z.object({
  saleId: z.string().uuid(),
  pickupAddress: z.string().trim().min(3).max(240),
  pickupReference: z.string().trim().max(240).default(""),
  notes: z.string().trim().max(1000).default(""),
  destinationZoneId: z.string().uuid().nullable(),
  originZoneId: z.string().uuid().nullable(),
  paymentMethod: z.string().trim().max(80).default("Pagamento no ato da entrega"),
});

export const createMarketplaceExpressDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => marketplaceInput.parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await (supabaseAdmin as any).rpc("create_marketplace_express_delivery", {
      _sale_id: data.saleId,
      _pickup_address: data.pickupAddress,
      _pickup_reference: data.pickupReference,
      _notes: data.notes,
      _destination_zone_id: data.destinationZoneId,
      _origin_zone_id: data.originZoneId,
      _payment_method: data.paymentMethod,
    });
    if (error) throw new Error(error.message);
    const row = Array.isArray(result) ? result[0] : result;
    if (!row?.tracking_code) throw new Error("A solicitação foi criada sem código de rastreio.");
    return row;
  });

const adminUpdateInput = z.object({
  deliveryId: z.string().uuid(),
  status: z.enum([
    "solicitacao_recebida","aguardando_confirmacao","confirmada","aguardando_recolha",
    "em_recolha","encomenda_recolhida","em_transito","chegou_ao_destino","entregue",
    "cancelada","falha_entrega",
  ]),
  driverId: z.string().uuid().nullable(),
  note: z.string().trim().max(1000).default(""),
  recipientReceivedBy: z.string().trim().max(120).default(""),
});

export const adminUpdateExpressDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => adminUpdateInput.parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: existing, error: readError } = await supabaseAdmin
      .from("express_deliveries")
      .select("id")
      .eq("id", data.deliveryId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!existing) throw new Error("A entrega selecionada não foi encontrada.");

    const { error: updateError } = await supabaseAdmin
      .from("express_deliveries")
      .update({
        delivery_status: data.status,
        assigned_driver_id: data.driverId,
        operational_note: data.note,
        recipient_received_by: data.recipientReceivedBy,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.deliveryId);

    if (updateError) throw new Error(updateError.message);
    return { ok: true };
  });

export const adminSaveExpressSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    basePrice: z.number().nonnegative().nullable(),
    marketplaceDiscountPercent: z.number().min(0).max(100),
    additionalFee: z.number().nonnegative(),
  }).parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("express_settings").update({
      base_price: data.basePrice,
      marketplace_discount_percent: data.marketplaceDiscountPercent,
      additional_fee: data.additionalFee,
      updated_at: new Date().toISOString(),
    }).eq("id", true);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
