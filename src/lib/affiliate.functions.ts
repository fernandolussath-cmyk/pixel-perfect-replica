import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function getAdminClient() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

async function assertAdmin(supabaseAdmin: any, userId: string) {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Apenas a administração pode executar esta operação.");
}

export const activateAffiliate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabaseAdmin = await getAdminClient();
    const { data: existing, error: readError } = await (supabaseAdmin as any)
      .from("affiliates")
      .select("id,user_id,code,status,created_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (existing) {
      if (existing.status !== "active") throw new Error("A tua conta de afiliado está suspensa. Contacta a administração.");
      return existing;
    }

    const code = "BIE" + crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
    const { data, error } = await (supabaseAdmin as any)
      .from("affiliates")
      .insert({ user_id: context.userId, code, status: "active" })
      .select("id,user_id,code,status,created_at")
      .single();
    if (error) throw new Error(error.message || "Não foi possível activar o programa de afiliados.");
    return data;
  });

export const getAffiliateDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabaseAdmin = await getAdminClient();
    const { data: affiliate, error } = await (supabaseAdmin as any)
      .from("affiliates")
      .select("id,user_id,code,status,created_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);

    const { data: availableProducts, error: productsError } = await (supabaseAdmin as any)
      .from("products")
      .select("id,name,price,affiliate_commission_percent")
      .eq("status", "aprovado")
      .eq("affiliate_enabled", true)
      .gt("affiliate_commission_percent", 0)
      .order("created_at", { ascending: false })
      .limit(100);
    if (productsError) throw new Error(productsError.message);

    if (!affiliate) {
      return {
        affiliate: null,
        clicks: 0,
        commissions: [],
        payouts: [],
        availableProducts: availableProducts ?? [],
        totals: { earned: 0, pending: 0, available: 0, requested: 0, paid: 0 },
      };
    }

    const [clicksResult, commissionsResult, payoutsResult] = await Promise.all([
      (supabaseAdmin as any).from("affiliate_clicks").select("id", { count: "exact", head: true }).eq("affiliate_id", affiliate.id),
      (supabaseAdmin as any).from("affiliate_commissions").select("id,product_name_snapshot,quantity,base_amount_kz,percent,amount_kz,status,created_at,delivered_at,paid_at").eq("affiliate_id", affiliate.id).order("created_at", { ascending: false }).limit(200),
      (supabaseAdmin as any).from("affiliate_payout_requests").select("id,amount_kz,status,note,admin_note,requested_at,reviewed_at").eq("affiliate_id", affiliate.id).order("requested_at", { ascending: false }).limit(100),
    ]);
    if (clicksResult.error) throw new Error(clicksResult.error.message);
    if (commissionsResult.error) throw new Error(commissionsResult.error.message);
    if (payoutsResult.error) throw new Error(payoutsResult.error.message);

    const commissions = commissionsResult.data ?? [];
    const totals = {
      earned: commissions.filter((row: any) => row.status !== "anulada").reduce((sum: number, row: any) => sum + Number(row.amount_kz || 0), 0),
      pending: commissions.filter((row: any) => row.status === "aguarda_entrega").reduce((sum: number, row: any) => sum + Number(row.amount_kz || 0), 0),
      available: commissions.filter((row: any) => row.status === "disponivel").reduce((sum: number, row: any) => sum + Number(row.amount_kz || 0), 0),
      requested: commissions.filter((row: any) => row.status === "solicitada").reduce((sum: number, row: any) => sum + Number(row.amount_kz || 0), 0),
      paid: commissions.filter((row: any) => row.status === "paga").reduce((sum: number, row: any) => sum + Number(row.amount_kz || 0), 0),
    };

    return {
      affiliate,
      clicks: clicksResult.count ?? 0,
      commissions,
      payouts: payoutsResult.data ?? [],
      availableProducts: availableProducts ?? [],
      totals,
    };
  });

export const recordAffiliateClick = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({
    affiliateCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{6,24}$/),
    productId: z.string().uuid(),
    visitorKey: z.string().trim().min(8).max(120),
  }).parse(data))
  .handler(async ({ data }) => {
    const supabaseAdmin = await getAdminClient();
    const [{ data: affiliate, error: affiliateError }, { data: product, error: productError }] = await Promise.all([
      (supabaseAdmin as any).from("affiliates").select("id").eq("code", data.affiliateCode).eq("status", "active").maybeSingle(),
      (supabaseAdmin as any).from("products").select("id,affiliate_enabled,affiliate_commission_percent,status").eq("id", data.productId).maybeSingle(),
    ]);
    if (affiliateError) throw new Error(affiliateError.message);
    if (productError) throw new Error(productError.message);
    if (!affiliate || !product || product.status !== "aprovado" || !product.affiliate_enabled || Number(product.affiliate_commission_percent) <= 0) {
      return { tracked: false };
    }
    const { error } = await (supabaseAdmin as any)
      .from("affiliate_clicks")
      .upsert({
        affiliate_id: affiliate.id,
        product_id: data.productId,
        visitor_key: data.visitorKey,
      }, { onConflict: "affiliate_id,product_id,visitor_key", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    return { tracked: true };
  });

export const requestAffiliatePayout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabaseAdmin = await getAdminClient();
    const { data, error } = await (supabaseAdmin as any).rpc("request_affiliate_payout", { _user_id: context.userId });
    if (error) throw new Error(error.message || "Não foi possível solicitar o levantamento.");
    return { requestId: data as string };
  });

export const getAdminAffiliatePayoutRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabaseAdmin = await getAdminClient();
    await assertAdmin(supabaseAdmin, context.userId);
    const { data: rows, error } = await (supabaseAdmin as any)
      .from("affiliate_payout_requests")
      .select("id,affiliate_id,amount_kz,status,note,admin_note,requested_at,reviewed_at,affiliates(code,user_id)")
      .order("requested_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    const userIds = [...new Set((rows ?? []).map((row: any) => row.affiliates?.user_id).filter(Boolean))];
    const { data: profiles, error: profilesError } = userIds.length
      ? await supabaseAdmin.from("profiles").select("id,full_name,phone").in("id", userIds)
      : { data: [], error: null };
    if (profilesError) throw new Error(profilesError.message);
    const profileById = new Map((profiles ?? []).map((profile: any) => [profile.id, profile]));
    return (rows ?? []).map((row: any) => ({
      ...row,
      affiliate_name: profileById.get(row.affiliates?.user_id)?.full_name || "Afiliado",
      affiliate_phone: profileById.get(row.affiliates?.user_id)?.phone || "",
      affiliate_code: row.affiliates?.code || "",
    }));
  });

export const reviewAffiliatePayout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    requestId: z.string().uuid(),
    decision: z.enum(["pago", "rejeitado"]),
    adminNote: z.string().trim().max(500).default(""),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const supabaseAdmin = await getAdminClient();
    await assertAdmin(supabaseAdmin, context.userId);
    const { error } = await (supabaseAdmin as any).rpc("review_affiliate_payout", {
      _admin_id: context.userId,
      _request_id: data.requestId,
      _decision: data.decision,
      _admin_note: data.adminNote,
    });
    if (error) throw new Error(error.message || "Não foi possível actualizar o levantamento.");
    return { ok: true };
  });


export const getPlatformAffiliateCampaign = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabaseAdmin = await getAdminClient();
    await assertAdmin(supabaseAdmin, context.userId);
    const { data: affiliate, error: affiliateError } = await (supabaseAdmin as any)
      .from("affiliates")
      .select("id,code,status,affiliate_type")
      .eq("affiliate_type", "platform")
      .maybeSingle();
    if (affiliateError) throw new Error(affiliateError.message);
    if (!affiliate) throw new Error("A identidade institucional do Bazar do Bié ainda não está configurada.");

    const [productsResult, commissionsResult, clicksResult] = await Promise.all([
      (supabaseAdmin as any).from("products")
        .select("id,name,price,affiliate_commission_percent")
        .eq("status", "aprovado")
        .eq("affiliate_enabled", true)
        .gt("affiliate_commission_percent", 0)
        .order("created_at", { ascending: false })
        .limit(100),
      (supabaseAdmin as any).from("affiliate_commissions")
        .select("id,amount_kz,status,created_at,product_name_snapshot")
        .eq("affiliate_id", affiliate.id)
        .order("created_at", { ascending: false })
        .limit(200),
      (supabaseAdmin as any).from("affiliate_clicks")
        .select("id", { count: "exact", head: true })
        .eq("affiliate_id", affiliate.id),
    ]);
    if (productsResult.error) throw new Error(productsResult.error.message);
    if (commissionsResult.error) throw new Error(commissionsResult.error.message);
    if (clicksResult.error) throw new Error(clicksResult.error.message);

    const commissions = commissionsResult.data ?? [];
    return {
      affiliate,
      products: productsResult.data ?? [],
      clicks: clicksResult.count ?? 0,
      totals: {
        pending: commissions.filter((row: any) => row.status === "aguarda_entrega").reduce((sum: number, row: any) => sum + Number(row.amount_kz || 0), 0),
        available: commissions.filter((row: any) => row.status === "disponivel").reduce((sum: number, row: any) => sum + Number(row.amount_kz || 0), 0),
        requested: commissions.filter((row: any) => row.status === "solicitada").reduce((sum: number, row: any) => sum + Number(row.amount_kz || 0), 0),
        paid: commissions.filter((row: any) => row.status === "paga").reduce((sum: number, row: any) => sum + Number(row.amount_kz || 0), 0),
      },
      commissions,
    };
  });

export const submitAffiliateSubscriptionRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    months: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]),
    discountPercent: z.number().min(0).max(17),
    amountKz: z.number().int().positive(),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const supabaseAdmin = await getAdminClient();
    const { data: existing, error: existingError } = await (supabaseAdmin as any)
      .from("affiliate_subscription_requests")
      .select("id,status")
      .eq("user_id", context.userId)
      .eq("status", "pending")
      .maybeSingle();
    if (existingError) throw new Error(existingError.message);
    if (existing) return { id: existing.id, status: existing.status };
    const { data: request, error } = await (supabaseAdmin as any)
      .from("affiliate_subscription_requests")
      .insert({ user_id: context.userId, months: data.months, discount_percent: data.discountPercent, amount_kz: data.amountKz, status: "pending" })
      .select("id,status")
      .single();
    if (error) throw new Error(error.message || "Não foi possível registar o pedido de adesão.");
    return request;
  });

export const getAdminAffiliateSubscriptionRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabaseAdmin = await getAdminClient();
    await assertAdmin(supabaseAdmin, context.userId);
    const { data, error } = await (supabaseAdmin as any)
      .from("affiliate_subscription_requests")
      .select("id,user_id,months,discount_percent,amount_kz,status,created_at,reviewed_at,admin_note")
      .order("created_at", { ascending: false }).limit(200);
    if (error) throw new Error(error.message);
    const ids = [...new Set((data ?? []).map((r:any) => r.user_id).filter(Boolean))];
    const { data: profiles, error: profileError } = ids.length
      ? await supabaseAdmin.from("profiles").select("id,full_name,phone").in("id", ids)
      : { data: [], error: null };
    if (profileError) throw new Error(profileError.message);
    const profileMap = new Map((profiles ?? []).map((p:any) => [p.id,p]));
    return (data ?? []).map((r:any) => ({ ...r, full_name: profileMap.get(r.user_id)?.full_name || "Nome não disponível", phone: profileMap.get(r.user_id)?.phone || "" }));
  });

export const reviewAffiliateSubscriptionRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    requestId: z.string().uuid(),
    decision: z.enum(["approved","rejected"]),
    approvedMonths: z.union([z.literal(1),z.literal(3),z.literal(6),z.literal(12)]).optional(),
    adminNote: z.string().trim().max(500).default(""),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const supabaseAdmin = await getAdminClient();
    await assertAdmin(supabaseAdmin, context.userId);
    const { data: request, error: readError } = await (supabaseAdmin as any)
      .from("affiliate_subscription_requests").select("id,user_id,months,status").eq("id",data.requestId).maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!request || request.status !== "pending") throw new Error("Este pedido já foi revisto ou não existe.");
    if (data.decision === "approved") {
      const approvedMonths = data.approvedMonths ?? Number(request.months);
      const discounts: Record<number,number> = { 1:0, 3:5, 6:11, 12:17 };
      const approvedDiscount = discounts[approvedMonths];
      const approvedAmount = Math.round(999 * approvedMonths * (1 - approvedDiscount/100));
      const { data: existingAffiliate, error: existingAffiliateError } = await (supabaseAdmin as any).from("affiliates").select("id").eq("user_id",request.user_id).maybeSingle();
      if (existingAffiliateError) throw new Error(existingAffiliateError.message);
      if (existingAffiliate) throw new Error("Este utilizador já tem uma conta de afiliado.");
      const code = "BIE" + crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
      const startDate = new Date();
      const expiryDate = new Date(startDate);
      expiryDate.setMonth(expiryDate.getMonth() + approvedMonths);
      const { error: affiliateError } = await (supabaseAdmin as any).from("affiliates")
        .insert({ user_id: request.user_id, code, status: "active", subscription_started_at: startDate.toISOString(), subscription_expires_at: expiryDate.toISOString(), subscription_months: approvedMonths });
      if (affiliateError && !affiliateError.message?.includes("duplicate")) throw new Error(affiliateError.message);
    }
    const approvedMonths = data.decision === "approved" ? (data.approvedMonths ?? Number(request.months)) : null;
    const discounts: Record<number,number> = { 1:0, 3:5, 6:11, 12:17 };
    const approvedDiscount = approvedMonths ? discounts[approvedMonths] : null;
    const approvedAmount = approvedMonths ? Math.round(999 * approvedMonths * (1 - Number(approvedDiscount)/100)) : null;
    const { error } = await (supabaseAdmin as any).from("affiliate_subscription_requests")
      .update({ status: data.decision, approved_months: approvedMonths, approved_discount_percent: approvedDiscount, approved_amount_kz: approvedAmount, reviewed_at: new Date().toISOString(), reviewed_by: context.userId, admin_note: data.adminNote })
      .eq("id", data.requestId).eq("status", "pending");
    if (error) throw new Error(error.message);
    return { ok: true };
  });
