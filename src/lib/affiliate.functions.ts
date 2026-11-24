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

const AFFILIATE_SUBSCRIPTION_NOTIFICATION_TYPE = "affiliate_subscription_request";

function subscriptionMetadata(value: unknown): Record<string, any> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, any>
    : {};
}

function affiliatePlan(months: 1 | 3 | 6 | 12) {
  const discounts: Record<number, number> = { 1: 0, 3: 5, 6: 11, 12: 17 };
  const discountPercent = discounts[months];
  const amountKz = Math.round(999 * months * (1 - discountPercent / 100));
  return { discountPercent, amountKz };
}

async function getAffiliateSubscriptionNotifications(supabaseAdmin: any, userId: string) {
  const { data, error } = await (supabaseAdmin as any)
    .from("notifications")
    .select("id,message,metadata,created_at")
    .eq("type", AFFILIATE_SUBSCRIPTION_NOTIFICATION_TYPE)
    .contains("metadata", { user_id: userId })
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row: any) => ({
    ...row,
    subscription: subscriptionMetadata(row.metadata),
  }));
}

async function getLatestApprovedAffiliateSubscription(supabaseAdmin: any, userId: string) {
  const rows = await getAffiliateSubscriptionNotifications(supabaseAdmin, userId);
  return rows.find((row: any) => row.subscription.status === "approved") ?? null;
}

async function getPendingAffiliateSubscriptionRequest(supabaseAdmin: any, userId: string) {
  const rows = await getAffiliateSubscriptionNotifications(supabaseAdmin, userId);
  return rows.find((row: any) => row.subscription.status === "pending") ?? null;
}

export const activateAffiliate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabaseAdmin = await getAdminClient();
    const { data: existing, error: readError } = await (supabaseAdmin as any)
      .from("affiliates")
      .select("id,user_id,code,status,created_at,affiliate_type")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);

    if (existing?.affiliate_type === "platform") return existing;

    const approvedRequest = await getLatestApprovedAffiliateSubscription(supabaseAdmin, context.userId);
    const expiresAt = approvedRequest?.subscription?.subscription_expires_at;
    if (!approvedRequest || !expiresAt || new Date(expiresAt).getTime() <= Date.now()) {
      throw new Error("A adesão ao programa de afiliados exige um plano pago e aprovação da administração. Escolhe um plano e solicita a adesão.");
    }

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
      .select("id,user_id,code,status,created_at,affiliate_type")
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

    const pendingRequest = await getPendingAffiliateSubscriptionRequest(supabaseAdmin, context.userId);
    let subscriptionRequestStatus = pendingRequest ? "pending" : "required";
    let validAffiliate = affiliate;

    if (affiliate && affiliate.affiliate_type !== "platform") {
      const approvedRequest = await getLatestApprovedAffiliateSubscription(supabaseAdmin, context.userId);
      const expiresAt = approvedRequest?.subscription?.subscription_expires_at;
      const membershipIsValid = !!expiresAt && new Date(expiresAt).getTime() > Date.now();

      if (!membershipIsValid) {
        subscriptionRequestStatus = approvedRequest ? "expired" : (pendingRequest ? "pending" : "required");
        if (affiliate.status === "active") {
          const { error: suspendError } = await (supabaseAdmin as any)
            .from("affiliates")
            .update({ status: "suspended" })
            .eq("id", affiliate.id);
          if (suspendError) throw new Error(suspendError.message);
        }
        validAffiliate = null;
      } else if (affiliate.status !== "active") {
        subscriptionRequestStatus = "suspended";
        validAffiliate = null;
      } else {
        subscriptionRequestStatus = "active";
      }
    }

    if (!validAffiliate) {
      return {
        affiliate: null,
        subscriptionRequestStatus,
        clicks: 0,
        commissions: [],
        payouts: [],
        availableProducts: availableProducts ?? [],
        totals: { earned: 0, pending: 0, available: 0, requested: 0, paid: 0 },
      };
    }

    const [clicksResult, commissionsResult, payoutsResult] = await Promise.all([
      (supabaseAdmin as any).from("affiliate_clicks").select("id", { count: "exact", head: true }).eq("affiliate_id", validAffiliate.id),
      (supabaseAdmin as any).from("affiliate_commissions").select("id,product_name_snapshot,quantity,base_amount_kz,percent,amount_kz,status,created_at,delivered_at,paid_at").eq("affiliate_id", validAffiliate.id).order("created_at", { ascending: false }).limit(200),
      (supabaseAdmin as any).from("affiliate_payout_requests").select("id,amount_kz,status,note,admin_note,requested_at,reviewed_at").eq("affiliate_id", validAffiliate.id).order("requested_at", { ascending: false }).limit(100),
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
      affiliate: validAffiliate,
      subscriptionRequestStatus,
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
      (supabaseAdmin as any).from("affiliates").select("id,user_id,status,affiliate_type").eq("code", data.affiliateCode).eq("status", "active").maybeSingle(),
      (supabaseAdmin as any).from("products").select("id,affiliate_enabled,affiliate_commission_percent,status").eq("id", data.productId).maybeSingle(),
    ]);
    if (affiliateError) throw new Error(affiliateError.message);
    if (productError) throw new Error(productError.message);

    if (affiliate && affiliate.affiliate_type !== "platform") {
      const approvedRequest = await getLatestApprovedAffiliateSubscription(supabaseAdmin, affiliate.user_id);
      const expiresAt = approvedRequest?.subscription?.subscription_expires_at;
      if (!expiresAt || new Date(expiresAt).getTime() <= Date.now()) {
        const { error: suspendError } = await (supabaseAdmin as any)
          .from("affiliates").update({ status: "suspended" }).eq("id", affiliate.id);
        if (suspendError) throw new Error(suspendError.message);
        return { tracked: false };
      }
    }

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
    const plan = affiliatePlan(data.months);
    if (data.discountPercent !== plan.discountPercent || data.amountKz !== plan.amountKz) {
      throw new Error("O valor do plano foi alterado. Actualiza a página e confirma o preço antes de solicitar a adesão.");
    }

    const existingPending = await getPendingAffiliateSubscriptionRequest(supabaseAdmin, context.userId);
    if (existingPending) return { id: existingPending.id, status: "pending" };

    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("full_name,phone")
      .eq("id", context.userId)
      .maybeSingle();
    if (profileError) throw new Error(profileError.message);

    const requestedAt = new Date().toISOString();
    const metadata = {
      user_id: context.userId,
      full_name: profile?.full_name || "",
      phone: profile?.phone || "",
      months: data.months,
      discount_percent: plan.discountPercent,
      amount_kz: plan.amountKz,
      status: "pending",
      requested_at: requestedAt,
      payment_method: "reference",
      payment_entity: "10116",
      payment_reference: "926892288",
    };
    const { data: request, error } = await (supabaseAdmin as any)
      .from("notifications")
      .insert({
        type: AFFILIATE_SUBSCRIPTION_NOTIFICATION_TYPE,
        recipient: "admin",
        message: `Novo pedido de adesão ao programa de afiliados: ${profile?.full_name || "Utilizador"} — ${data.months} mês(es), ${plan.amountKz.toLocaleString("pt-AO")} Kz.`,
        metadata,
        read: false,
      })
      .select("id,created_at")
      .single();
    if (error) throw new Error(error.message || "Não foi possível registar o pedido de adesão.");
    return { id: request.id, status: "pending", created_at: request.created_at };
  });

export const getAdminAffiliateSubscriptionRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabaseAdmin = await getAdminClient();
    await assertAdmin(supabaseAdmin, context.userId);
    const { data, error } = await (supabaseAdmin as any)
      .from("notifications")
      .select("id,message,metadata,created_at")
      .eq("type", AFFILIATE_SUBSCRIPTION_NOTIFICATION_TYPE)
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);

    const rows = (data ?? []).map((row: any) => ({
      ...row,
      subscription: subscriptionMetadata(row.metadata),
    }));
    const ids = [...new Set(rows.map((row: any) => row.subscription.user_id).filter(Boolean))];
    const { data: profiles, error: profileError } = ids.length
      ? await supabaseAdmin.from("profiles").select("id,full_name,phone").in("id", ids)
      : { data: [], error: null };
    if (profileError) throw new Error(profileError.message);
    const profileMap = new Map((profiles ?? []).map((profile: any) => [profile.id, profile]));

    return rows.map((row: any) => ({
      id: row.id,
      user_id: row.subscription.user_id,
      months: Number(row.subscription.months ?? 1),
      discount_percent: Number(row.subscription.discount_percent ?? 0),
      amount_kz: Number(row.subscription.amount_kz ?? 999),
      status: row.subscription.status ?? "pending",
      created_at: row.subscription.requested_at ?? row.created_at,
      reviewed_at: row.subscription.reviewed_at ?? null,
      admin_note: row.subscription.admin_note ?? "",
      full_name: row.subscription.full_name || profileMap.get(row.subscription.user_id)?.full_name || "Nome não disponível",
      phone: row.subscription.phone || profileMap.get(row.subscription.user_id)?.phone || "",
    }));
  });

export const reviewAffiliateSubscriptionRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    requestId: z.string().uuid(),
    decision: z.enum(["approved", "rejected"]),
    approvedMonths: z.union([z.literal(1), z.literal(3), z.literal(6), z.literal(12)]).optional(),
    adminNote: z.string().trim().max(500).default(""),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const supabaseAdmin = await getAdminClient();
    await assertAdmin(supabaseAdmin, context.userId);
    const { data: request, error: readError } = await (supabaseAdmin as any)
      .from("notifications")
      .select("id,message,metadata,created_at")
      .eq("id", data.requestId)
      .eq("type", AFFILIATE_SUBSCRIPTION_NOTIFICATION_TYPE)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!request) throw new Error("Este pedido de adesão não existe.");
    const requestMetadata = subscriptionMetadata(request.metadata);
    if (requestMetadata.status !== "pending") throw new Error("Este pedido já foi revisto.");

    const reviewedAt = new Date().toISOString();
    let updatedMetadata: Record<string, any> = {
      ...requestMetadata,
      reviewed_at: reviewedAt,
      reviewed_by: context.userId,
      admin_note: data.adminNote,
    };
    let nextMessage = request.message || "Pedido de adesão ao programa de afiliados";

    if (data.decision === "approved") {
      const approvedMonths = data.approvedMonths ?? Number(requestMetadata.months);
      const plan = affiliatePlan(approvedMonths as 1 | 3 | 6 | 12);
      const userId = String(requestMetadata.user_id || "");
      if (!userId) throw new Error("O pedido não contém o identificador do utilizador.");

      const previousApproval = await getLatestApprovedAffiliateSubscription(supabaseAdmin, userId);
      const previousExpiry = previousApproval?.subscription?.subscription_expires_at;
      const now = new Date();
      const startsAt = previousExpiry && new Date(previousExpiry).getTime() > now.getTime()
        ? new Date(previousExpiry)
        : now;
      const expiresAt = new Date(startsAt);
      expiresAt.setMonth(expiresAt.getMonth() + approvedMonths);

      const { data: existingAffiliate, error: existingAffiliateError } = await (supabaseAdmin as any)
        .from("affiliates")
        .select("id,user_id,code,status")
        .eq("user_id", userId)
        .maybeSingle();
      if (existingAffiliateError) throw new Error(existingAffiliateError.message);

      if (existingAffiliate) {
        const { error: affiliateUpdateError } = await (supabaseAdmin as any)
          .from("affiliates")
          .update({ status: "active" })
          .eq("id", existingAffiliate.id);
        if (affiliateUpdateError) throw new Error(affiliateUpdateError.message);
      } else {
        const code = "BIE" + crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
        const { error: affiliateInsertError } = await (supabaseAdmin as any)
          .from("affiliates")
          .insert({ user_id: userId, code, status: "active" });
        if (affiliateInsertError) throw new Error(affiliateInsertError.message);
      }

      updatedMetadata = {
        ...updatedMetadata,
        status: "approved",
        approved_months: approvedMonths,
        approved_discount_percent: plan.discountPercent,
        approved_amount_kz: plan.amountKz,
        subscription_started_at: startsAt.toISOString(),
        subscription_expires_at: expiresAt.toISOString(),
      };
      nextMessage = `Adesão de afiliado aprovada: ${requestMetadata.full_name || "Utilizador"} — ${approvedMonths} mês(es).`;
    } else {
      updatedMetadata = { ...updatedMetadata, status: "rejected" };
      nextMessage = `Pedido de adesão ao programa de afiliados rejeitado: ${requestMetadata.full_name || "Utilizador"}.`;
    }

    const { error: updateError } = await (supabaseAdmin as any)
      .from("notifications")
      .update({ metadata: updatedMetadata, message: nextMessage, read: false })
      .eq("id", data.requestId)
      .eq("type", AFFILIATE_SUBSCRIPTION_NOTIFICATION_TYPE);
    if (updateError) throw new Error(updateError.message);
    return { ok: true };
  });
