import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function assertExpressAdmin(supabaseAdmin: any, userId: string) {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Apenas a administração pode gerir entregas do Bazar Express.");
}

export const getAdminMarketplaceExpressOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await assertExpressAdmin(supabaseAdmin, context.userId);
    const { data, error } = await (supabaseAdmin as any)
      .from("product_reservations")
      .select("id,tracking_code,product_id,seller_id,buyer_name,buyer_phone,buyer_address,public_landmarks,requested_quantity,status,created_at,unit_price_snapshot,delivery_fee_snapshot,products(name),sellers(full_name,store_name,phone)")
      .in("status", ["confirmed", "preparing", "shipped"])
      .order("created_at", { ascending: false })
      .limit(300);
    if (error) throw new Error(error.message);
    return data ?? [];
  });

export const updateMarketplaceExpressStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    reservationId: z.string().uuid(),
    status: z.enum(["delivered", "refused"]),
    note: z.string().trim().max(500).default(""),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await assertExpressAdmin(supabaseAdmin, context.userId);
    const { data: reservation, error: readError } = await (supabaseAdmin as any)
      .from("product_reservations")
      .select("id,status")
      .eq("id", data.reservationId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!reservation || !["confirmed", "preparing", "shipped"].includes(reservation.status)) {
      throw new Error("Esta encomenda não está disponível para conclusão pelo Bazar Express.");
    }
    if (data.status === "delivered" && reservation.status !== "shipped") {
      throw new Error("A encomenda só pode ser concluída depois de ser entregue ao Bazar Express.");
    }
    if (data.status === "refused" && reservation.status !== "shipped") {
      throw new Error("Só podes registar uma recusa depois da tentativa de entrega.");
    }

    const { data: updated, error } = await (supabaseAdmin as any)
      .from("product_reservations")
      .update({ status: data.status, resolved_at: new Date().toISOString() })
      .eq("id", data.reservationId)
      .eq("status", reservation.status)
      .select("id,status")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) throw new Error("A encomenda já foi actualizada por outro operador.");

    if (data.note) {
      const { data: current } = await (supabaseAdmin as any)
        .from("product_reservations").select("status_history").eq("id", data.reservationId).maybeSingle();
      if (current?.status_history) {
        await (supabaseAdmin as any).from("product_reservations")
          .update({ status_history: [...current.status_history, {
            status: data.status, created_at: new Date().toISOString(),
            note: data.note, source: "bazar_express_admin",
          }] })
          .eq("id", data.reservationId);
      }
    }
    return { ok: true, status: data.status };
  });
