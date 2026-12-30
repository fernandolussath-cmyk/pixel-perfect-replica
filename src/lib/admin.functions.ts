import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function assertAdmin(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Apenas o administrador pode executar esta ação.");
}

async function refreshSellerBlock(supabaseAdmin: any, sellerId: string) {
  const { data } = await supabaseAdmin
    .from("commissions")
    .select("id")
    .eq("seller_id", sellerId)
    .eq("status", "pendente")
    .limit(1);
  const hasPending = (data?.length ?? 0) > 0;
  if (!hasPending) {
    await supabaseAdmin
      .from("sellers")
      .update({ can_publish: true, account_status: "ativa", block_reason: null })
      .eq("id", sellerId);
  }
}

export const setProductStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        productId: z.string().uuid(),
        status: z.enum(["pendente", "aprovado", "rejeitado", "suspenso", "vendido"]),
        reason: z.string().trim().max(400).optional().default(""),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("products")
      .update({
        status: data.status,
        rejection_reason: data.status === "rejeitado" || data.status === "suspenso" ? data.reason : null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.productId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const setServiceStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      serviceId: z.string().uuid(),
      status: z.enum(["aprovado", "rejeitado"]),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("services")
      .update({ status: data.status, updated_at: new Date().toISOString() })
      .eq("id", data.serviceId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const setSellerBlock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        sellerId: z.string().uuid(),
        canPublish: z.boolean(),
        reason: z.string().trim().max(400).optional().default(""),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("sellers")
      .update({
        can_publish: data.canPublish,
        account_status: data.canPublish ? "ativa" : "bloqueada",
        block_reason: data.canPublish ? null : data.reason || "Comissão pendente",
      })
      .eq("id", data.sellerId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const setCommissionStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        commissionId: z.string().uuid(),
        status: z.enum(["pendente", "em_analise", "pago", "rejeitado"]),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: commission, error: readError } = await supabaseAdmin
      .from("commissions")
      .select("id, seller_id")
      .eq("id", data.commissionId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!commission) throw new Error("Comissão não encontrada.");

    const { error } = await supabaseAdmin
      .from("commissions")
      .update({ status: data.status, paid_at: data.status === "pago" ? new Date().toISOString() : null })
      .eq("id", data.commissionId);
    if (error) throw new Error(error.message);

    if (data.status === "pago") await refreshSellerBlock(supabaseAdmin, commission.seller_id);
    return { ok: true };
  });

export const reviewCommissionPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        paymentId: z.string().uuid(),
        approve: z.boolean(),
        note: z.string().trim().max(400).optional().default(""),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: payment, error } = await supabaseAdmin
      .from("commission_payments")
      .select("id, commission_id, seller_id")
      .eq("id", data.paymentId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!payment) throw new Error("Pagamento não encontrado.");

    const reviewedAt = new Date().toISOString();
    const { error: paymentUpdateError } = await supabaseAdmin
      .from("commission_payments")
      .update({
        status: data.approve ? "confirmado" : "rejeitado",
        admin_note: data.note,
        confirmed_at: reviewedAt,
      })
      .eq("id", payment.id);
    if (paymentUpdateError) {
      throw new Error(`Não foi possível atualizar o pagamento: ${paymentUpdateError.message}`);
    }

    const { error: commissionUpdateError } = await supabaseAdmin
      .from("commissions")
      .update({
        status: data.approve ? "pago" : "pendente",
        paid_at: data.approve ? reviewedAt : null,
      })
      .eq("id", payment.commission_id);
    if (commissionUpdateError) {
      // Do not leave the payment looking confirmed if its commission update failed.
      const { error: rollbackError } = await supabaseAdmin
        .from("commission_payments")
        .update({ status: "em_analise", confirmed_at: null })
        .eq("id", payment.id);
      const rollbackNote = rollbackError ? ` A reversão também falhou: ${rollbackError.message}` : "";
      throw new Error(`O pagamento não foi concluído porque a comissão não foi atualizada: ${commissionUpdateError.message}.${rollbackNote}`);
    }

    if (data.approve) await refreshSellerBlock(supabaseAdmin, payment.seller_id);
    return { ok: true };
  });

export const saveCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        id: z.string().uuid().nullable().default(null),
        name: z.string().trim().min(2).max(60),
        description: z.string().trim().max(200).default(""),
        active: z.boolean().default(true),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const slug = data.name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    if (data.id) {
      const { error } = await supabaseAdmin
        .from("categories")
        .update({ name: data.name, description: data.description, active: data.active, slug })
        .eq("id", data.id);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabaseAdmin
        .from("categories")
        .insert({ name: data.name, description: data.description, active: data.active, slug });
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });

export const deleteCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("categories").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const uploadSiteLogo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ mimeType: z.enum(["image/png","image/jpeg","image/webp"]), base64: z.string().min(1).max(3_000_000) }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const bytes = Buffer.from(data.base64, "base64");
    if (bytes.byteLength > 2 * 1024 * 1024) throw new Error("A imagem excede 2 MB.");
    const ext = data.mimeType === "image/jpeg" ? "jpg" : data.mimeType.split("/")[1];
    const path = `logo/${Date.now()}-${crypto.randomUUID()}.${ext}`;
    const { error: uploadError } = await supabaseAdmin.storage.from("site-brand").upload(path, bytes, { contentType: data.mimeType, cacheControl: "3600", upsert: false });
    if (uploadError) throw new Error(uploadError.message);
    const { data: urlData } = supabaseAdmin.storage.from("site-brand").getPublicUrl(path);
    const { error } = await supabaseAdmin.from("site_settings").update({ logo_url: urlData.publicUrl, updated_at: new Date().toISOString() }).eq("id", true);
    if (error) throw new Error(error.message);
    return { logo_url: urlData.publicUrl };
  });

export const saveSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        contactEmail: z.string().trim().email().max(200),
        adminEmail: z.string().trim().email().max(200),
        whatsapp: z.string().trim().min(6).max(30),
        instagramUrl: z.string().trim().max(300).default(""),
        deliveryNote: z.string().trim().max(300),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date().toISOString();
    const { error } = await supabaseAdmin
      .from("site_settings")
      .update({
        contact_email: data.contactEmail,
        admin_email: data.adminEmail,
        whatsapp: data.whatsapp,
        instagram_url: data.instagramUrl,
        delivery_note: data.deliveryNote,
        updated_at: now,
      })
      .eq("id", true);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteComment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("comments").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const markNotificationsRead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("notifications").update({ read: true }).eq("read", false);
    return { ok: true };
  });

export const removeDemoData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("products").delete().eq("is_demo", true);
    if (error) throw new Error(error.message);
    return { ok: true };
  });


export const ensureConfiguredAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: authUser, error: authError } = await supabaseAdmin.auth.admin.getUserById(context.userId);
    if (authError || !authUser.user?.email) return { isAdmin: false };

    const { data: settings, error: settingsError } = await supabaseAdmin
      .from("site_settings")
      .select("admin_email")
      .eq("id", true)
      .maybeSingle();
    if (settingsError) throw new Error(settingsError.message);

    const configuredEmail = String(settings?.admin_email ?? "").trim().toLowerCase();
    const currentEmail = String(authUser.user.email).trim().toLowerCase();
    if (!configuredEmail || currentEmail !== configuredEmail) return { isAdmin: false };

    const { error: roleError } = await supabaseAdmin
      .from("user_roles")
      .upsert({ user_id: context.userId, role: "admin" }, { onConflict: "user_id,role", ignoreDuplicates: true });
    if (roleError) throw new Error(roleError.message);

    return { isAdmin: true };
  });


export const getAdminBuyerPaymentProofs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await (supabaseAdmin as any)
      .from("buyer_payment_proofs")
      .select("id,reservation_id,proof_path,buyer_phone,status,admin_note,submitted_at,reviewed_at,product_reservations!inner(id,tracking_code,buyer_name,buyer_phone,payment_method,payment_status,requested_quantity,unit_price_snapshot,delivery_fee_snapshot,product_id,seller_id,products(name),sellers(store_name,full_name))")
      .order("submitted_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message || "Não foi possível carregar os comprovativos.");
    return data ?? [];
  });

export const reviewAdminBuyerPaymentProof = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    proofId: z.string().uuid(),
    approve: z.boolean(),
    note: z.string().trim().max(400).default(""),
  }).parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await (supabaseAdmin as any).rpc("review_buyer_payment_proof", {
      _proof_id: data.proofId,
      _admin_user_id: context.userId,
      _approve: data.approve,
      _note: data.note,
    });
    if (error) throw new Error(error.message || "Não foi possível rever o pagamento.");
    return { ok: true };
  });
