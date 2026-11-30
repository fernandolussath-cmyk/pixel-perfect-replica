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
  const discountPercent = discounts[months] ?? 0;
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
      .select("id,user_id,code,status,created_at,affiliate_type,subscription_started_at,subscription_expires_at,subscription_months,recruited_by_affiliate_id,block_reason")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);

    const { data: availableProducts, error: productsError } = await (supabaseAdmin as any)
      .from("products")
      .select("id,name,price,affiliate_commission_percent,product_images(url,position)")
      .eq("status", "aprovado")
      .eq("affiliate_enabled", true)
      .gt("affiliate_commission_percent", 0)
      .order("created_at", { ascending: false })
      .limit(100);
    if (productsError) throw new Error(productsError.message);

    const pendingRequest = await getPendingAffiliateSubscriptionRequest(supabaseAdmin, context.userId);
    let subscriptionRequestStatus = pendingRequest ? "pending" : "required";
    let promotionAllowed = !!affiliate;
    if (affiliate && affiliate.affiliate_type !== "platform") {
      const approvedRequest = await getLatestApprovedAffiliateSubscription(supabaseAdmin, context.userId);
      const requestExpiry = approvedRequest?.subscription?.subscription_expires_at;
      const expiresAt = affiliate.subscription_expires_at || requestExpiry || null;
      if (affiliate.status !== "active") {
        subscriptionRequestStatus = "suspended";
        promotionAllowed = false;
      } else if (!expiresAt) {
        subscriptionRequestStatus = pendingRequest ? "pending" : "required";
        promotionAllowed = false;
      } else if (new Date(expiresAt).getTime() <= Date.now()) {
        subscriptionRequestStatus = pendingRequest ? "pending" : "expired";
        promotionAllowed = false;
      } else {
        subscriptionRequestStatus = "active";
        promotionAllowed = true;
      }
    }

    const settingsResult = await (supabaseAdmin as any)
      .from("affiliate_program_settings")
      .select("minimum_payout_kz,daily_payout_limit_kz,referral_reward_percent,referral_reward_months,processing_hours_min,processing_hours_max")
      .eq("id", true)
      .maybeSingle();
    if (settingsResult.error) throw new Error(settingsResult.error.message);
    const settings = settingsResult.data ?? {
      minimum_payout_kz: 5000, daily_payout_limit_kz: 25000,
      referral_reward_percent: 5, referral_reward_months: 6,
      processing_hours_min: 24, processing_hours_max: 72,
    };
    const profileResult = await supabaseAdmin.from("profiles").select("full_name,phone").eq("id", context.userId).maybeSingle();
    if (profileResult.error) throw new Error(profileResult.error.message);
    const siteSettings = await (supabaseAdmin as any).from("site_settings").select("whatsapp").eq("id", true).maybeSingle();
    if (siteSettings.error) throw new Error(siteSettings.error.message);
    const whatsapp = String(siteSettings.data?.whatsapp ?? "").replace(/[^0-9]/g, "");

    if (!affiliate) {
      return {
        affiliate: null, profile: profileResult.data, subscriptionRequestStatus,
        promotionAllowed: false, clicks: 0, commissions: [], payouts: [], payoutStatusHistory: [],
        availableProducts: availableProducts ?? [], recruitmentRewards: [], referrals: [],
        referralStats: { total: 0, approved: 0, active: 0 },
        totals: { earned: 0, pending: 0, available: 0, requested: 0, paid: 0, directSales: 0 },
        settings, whatsapp, dailyUsed: 0,
      };
    }

    const [clicksResult, commissionsResult, payoutsResult, rewardsResult, referralsResult] = await Promise.all([
      (supabaseAdmin as any).from("affiliate_clicks").select("id", { count: "exact", head: true }).eq("affiliate_id", affiliate.id),
      (supabaseAdmin as any).from("affiliate_commissions")
        .select("id,product_id,sale_id,product_name_snapshot,quantity,base_amount_kz,percent,amount_kz,status,created_at,delivered_at,paid_at,sales(amount)")
        .eq("affiliate_id", affiliate.id).order("created_at", { ascending: false }).limit(500),
      (supabaseAdmin as any).from("affiliate_payout_requests")
        .select("id,amount_kz,status,note,admin_note,requested_at,reviewed_at,payment_date,payment_reference,payment_observation")
        .eq("affiliate_id", affiliate.id).order("requested_at", { ascending: false }).limit(200),
      (supabaseAdmin as any).from("affiliate_recruitment_rewards")
        .select("id,recruited_affiliate_id,source_commission_id,eligible_commission_amount_kz,percent,reward_amount_kz,status,reward_window_started_at,reward_window_expires_at,created_at,paid_at")
        .eq("recruiter_affiliate_id", affiliate.id).order("created_at", { ascending: false }).limit(500),
      (supabaseAdmin as any).from("affiliate_recruitment_attributions")
        .select("id,referred_user_id,status,created_at,referral_code_snapshot,review_note")
        .eq("recruiter_affiliate_id", affiliate.id).order("created_at", { ascending: false }).limit(500),
    ]);
    if (clicksResult.error) throw new Error(clicksResult.error.message);
    if (commissionsResult.error) throw new Error(commissionsResult.error.message);
    if (payoutsResult.error) throw new Error(payoutsResult.error.message);
    if (rewardsResult.error) throw new Error(rewardsResult.error.message);
    if (referralsResult.error) throw new Error(referralsResult.error.message);

    const payoutIds = (payoutsResult.data ?? []).map((row: any) => row.id);
    const payoutStatusHistoryResult = payoutIds.length
      ? await (supabaseAdmin as any).from("affiliate_payout_status_history")
          .select("id,payout_request_id,old_status,new_status,note,changed_at,changed_by")
          .in("payout_request_id", payoutIds)
          .order("changed_at", { ascending: false })
      : { data: [], error: null };
    if (payoutStatusHistoryResult.error) throw new Error(payoutStatusHistoryResult.error.message);

    const commissions = commissionsResult.data ?? [];
    const recruitmentRewards = rewardsResult.data ?? [];
    const commissionIds = commissions.map((row: any) => row.id);
    const rewardIds = recruitmentRewards.map((row: any) => row.id);
    const [commissionAllocations, rewardAllocations] = await Promise.all([
      commissionIds.length
        ? (supabaseAdmin as any).from("affiliate_payout_allocations").select("commission_id,amount_kz,status").in("commission_id", commissionIds)
        : Promise.resolve({ data: [], error: null }),
      rewardIds.length
        ? (supabaseAdmin as any).from("affiliate_payout_allocations").select("recruitment_reward_id,amount_kz,status").in("recruitment_reward_id", rewardIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (commissionAllocations.error) throw new Error(commissionAllocations.error.message);
    if (rewardAllocations.error) throw new Error(rewardAllocations.error.message);

    const allocatedFor = (rows: any[], id: string, field: string, status: string) =>
      rows.filter((r: any) => r[field] === id && r.status === status).reduce((sum: number, r: any) => sum + Number(r.amount_kz || 0), 0);
    const directAvailable = commissions.reduce((sum: number, row: any) => {
      if (!["disponivel", "solicitada"].includes(row.status)) return sum;
      return sum + Math.max(0, Number(row.amount_kz) - allocatedFor(commissionAllocations.data ?? [], row.id, "commission_id", "reserved") - allocatedFor(commissionAllocations.data ?? [], row.id, "commission_id", "paid"));
    }, 0);
    const directRequested = (commissionAllocations.data ?? []).filter((r: any) => r.status === "reserved").reduce((sum: number, r: any) => sum + Number(r.amount_kz || 0), 0);
    const directPaid = commissions.reduce((sum: number, row: any) => {
      if (row.status === "paga") return sum + Number(row.amount_kz || 0);
      return sum + allocatedFor(commissionAllocations.data ?? [], row.id, "commission_id", "paid");
    }, 0);
    const rewardAvailable = recruitmentRewards.reduce((sum: number, row: any) => {
      if (!["disponivel", "solicitada"].includes(row.status)) return sum;
      return sum + Math.max(0, Number(row.reward_amount_kz) - allocatedFor(rewardAllocations.data ?? [], row.id, "recruitment_reward_id", "reserved") - allocatedFor(rewardAllocations.data ?? [], row.id, "recruitment_reward_id", "paid"));
    }, 0);
    const rewardRequested = (rewardAllocations.data ?? []).filter((r: any) => r.status === "reserved").reduce((sum: number, r: any) => sum + Number(r.amount_kz || 0), 0);
    const rewardPaid = recruitmentRewards.reduce((sum: number, row: any) => {
      if (row.status === "paga") return sum + Number(row.reward_amount_kz || 0);
      return sum + allocatedFor(rewardAllocations.data ?? [], row.id, "recruitment_reward_id", "paid");
    }, 0);

    const referredUserIds = [...new Set<string>((referralsResult.data ?? []).map((r: any) => r.referred_user_id).filter((id: unknown): id is string => typeof id === "string" && id.length > 0))];
    const [profilesResult, recruitedAffiliatesResult] = await Promise.all([
      referredUserIds.length
        ? supabaseAdmin.from("profiles").select("id,full_name,phone").in("id", referredUserIds)
        : Promise.resolve({ data: [], error: null }),
      referredUserIds.length
        ? (supabaseAdmin as any).from("affiliates").select("id,user_id,code,status,subscription_started_at,subscription_expires_at").in("user_id", referredUserIds)
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (profilesResult.error) throw new Error(profilesResult.error.message);
    if (recruitedAffiliatesResult.error) throw new Error(recruitedAffiliatesResult.error.message);
    const profilesById = new Map((profilesResult.data ?? []).map((p: any) => [p.id, p]));
    const affiliateByUser = new Map((recruitedAffiliatesResult.data ?? []).map((a: any) => [a.user_id, a]));
    const referrals = (referralsResult.data ?? []).map((r: any) => {
      const recruited = affiliateByUser.get(r.referred_user_id) as any;
      const profile = profilesById.get(r.referred_user_id) as any;
      const hasValidMembership = !!recruited?.subscription_expires_at
        && new Date(recruited.subscription_expires_at).getTime() > Date.now();
      const active = recruited?.status === "active" && hasValidMembership;
      const affiliateStatus = !recruited
        ? "registered"
        : recruited.status === "suspended"
          ? "blocked"
          : active
            ? "active"
            : "expired";
      return {
        ...r, full_name: profile?.full_name || "Utilizador convidado",
        affiliate_code: recruited?.code || null,
        affiliate_status: affiliateStatus,
        membership_expires_at: recruited?.subscription_expires_at || null,
      };
    });

    // Calculate daily usage directly through the already-authorized server client.
    // This avoids making the seller dashboard depend on an additional RPC being
    // present in PostgREST's schema cache; the payout RPC still enforces limits.
    const luandaDay = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Luanda", year: "numeric", month: "2-digit", day: "2-digit",
    }).format(new Date());
    const dayStart = new Date(luandaDay + "T00:00:00+01:00").toISOString();
    const dayEnd = new Date(new Date(dayStart).getTime() + 24 * 60 * 60 * 1000).toISOString();
    const dailyUsageResult = await (supabaseAdmin as any)
      .from("affiliate_payout_requests")
      .select("amount_kz,status")
      .eq("affiliate_id", affiliate.id)
      .gte("requested_at", dayStart)
      .lt("requested_at", dayEnd);
    if (dailyUsageResult.error) throw new Error(dailyUsageResult.error.message);
    const dailyUsed = (dailyUsageResult.data ?? [])
      .filter((p: any) => !["rejeitado", "cancelado"].includes(p.status))
      .reduce((sum: number, p: any) => sum + Number(p.amount_kz ?? 0), 0);

    const directPending = commissions.filter((row: any) => row.status === "aguarda_entrega").reduce((sum: number, row: any) => sum + Number(row.amount_kz || 0), 0);
    const rewardPending = recruitmentRewards.filter((row: any) => row.status === "aguarda_confirmacao").reduce((sum: number, row: any) => sum + Number(row.reward_amount_kz || 0), 0);
    const directEarned = commissions.filter((row: any) => row.status !== "anulada").reduce((sum: number, row: any) => sum + Number(row.amount_kz || 0), 0);
    const rewardEarned = recruitmentRewards.filter((row: any) => row.status !== "anulada").reduce((sum: number, row: any) => sum + Number(row.reward_amount_kz || 0), 0);

    return {
      affiliate,
      profile: profileResult.data,
      subscriptionRequestStatus,
      promotionAllowed,
      clicks: clicksResult.count ?? 0,
      commissions,
      payouts: payoutsResult.data ?? [],
      payoutStatusHistory: payoutStatusHistoryResult.data ?? [],
      availableProducts: availableProducts ?? [],
      recruitmentRewards,
      referrals,
      referralStats: {
        total: referrals.length,
        approved: referrals.filter((r: any) => ["active", "blocked", "expired"].includes(r.affiliate_status)).length,
        active: referrals.filter((r: any) => r.affiliate_status === "active").length,
      },
      totals: {
        earned: directEarned + rewardEarned,
        pending: directPending + rewardPending,
        available: directAvailable + rewardAvailable,
        requested: directRequested + rewardRequested,
        paid: directPaid + rewardPaid,
        directSales: commissions.filter((r: any) => r.status !== "anulada").length,
        directAvailable,
        rewardAvailable,
        directRequested,
        rewardRequested,
        directPaid,
        rewardPaid,
      },
      settings,
      whatsapp,
      dailyUsed,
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
      (supabaseAdmin as any).from("affiliates").select("id,user_id,status,affiliate_type,subscription_expires_at").eq("code", data.affiliateCode).eq("status", "active").maybeSingle(),
      (supabaseAdmin as any).from("products").select("id,affiliate_enabled,affiliate_commission_percent,status").eq("id", data.productId).maybeSingle(),
    ]);
    if (affiliateError) throw new Error(affiliateError.message);
    if (productError) throw new Error(productError.message);

    if (affiliate && affiliate.affiliate_type !== "platform") {
      const approvedRequest = await getLatestApprovedAffiliateSubscription(supabaseAdmin, affiliate.user_id);
      const expiresAt = affiliate.subscription_expires_at || approvedRequest?.subscription?.subscription_expires_at || null;
      if (!expiresAt) {
        // Legacy account without a verified paid term: block tracking but preserve
        // the account and its historic balance so the owner can request renewal.
        return { tracked: false };
      }
      if (new Date(expiresAt).getTime() <= Date.now()) {
        // Expiry blocks attribution but is not an administrative suspension.
        // The member can still renew and access historical earnings.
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
  .inputValidator((data: unknown) => z.object({
    amountKz: z.number().positive().max(100000000),
    clientRequestKey: z.string().uuid(),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: requestId, error } = await (context.supabase as any).rpc("request_affiliate_payout", {
      _amount: data.amountKz,
      _client_request_key: data.clientRequestKey,
    });
    if (error) throw new Error(error.message || "Não foi possível solicitar o levantamento.");
    return { requestId: requestId as string };
  });

export const getAdminAffiliatePayoutRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabaseAdmin = await getAdminClient();
    await assertAdmin(supabaseAdmin, context.userId);
    const { data: rows, error } = await (supabaseAdmin as any)
      .from("affiliate_payout_requests")
      .select("id,affiliate_id,amount_kz,status,note,admin_note,requested_at,reviewed_at,payment_date,payment_reference,payment_observation,affiliates(code,user_id)")
      .order("requested_at", { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    const userIds = [...new Set<string>((rows ?? []).map((row: any) => row.affiliates?.user_id).filter((id: unknown): id is string => typeof id === "string" && id.length > 0))];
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
    decision: z.enum(["em_processamento", "pago", "rejeitado", "cancelado"]),
    adminNote: z.string().trim().max(500).default(""),
    paymentDate: z.string().optional(),
    paymentReference: z.string().trim().max(150).default(""),
    paymentObservation: z.string().trim().max(500).default(""),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const supabaseAdmin = await getAdminClient();
    await assertAdmin(supabaseAdmin, context.userId);
    const { error } = await (context.supabase as any).rpc("review_affiliate_payout", {
      _request_id: data.requestId,
      _decision: data.decision,
      _admin_note: data.adminNote,
      _payment_date: data.paymentDate || null,
      _payment_reference: data.paymentReference,
      _payment_observation: data.paymentObservation,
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
    const ids = [...new Set<string>(rows.map((row: any) => row.subscription.user_id).filter((id: unknown): id is string => typeof id === "string" && id.length > 0))];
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
    if (requestMetadata["status"] !== "pending") throw new Error("Este pedido já foi revisto.");

    const reviewedAt = new Date().toISOString();
    let updatedMetadata: Record<string, any> = {
      ...requestMetadata,
      reviewed_at: reviewedAt,
      reviewed_by: context.userId,
      admin_note: data.adminNote,
    };
    let nextMessage = request.message || "Pedido de adesão ao programa de afiliados";

    if (data.decision === "approved") {
      const approvedMonths = data.approvedMonths ?? Number(requestMetadata["months"]);
      const plan = affiliatePlan(approvedMonths as 1 | 3 | 6 | 12);
      const userId = String(requestMetadata["user_id"] || "");
      if (!userId) throw new Error("O pedido não contém o identificador do utilizador.");

      const previousApproval = await getLatestApprovedAffiliateSubscription(supabaseAdmin, userId);
      const previousExpiry = previousApproval?.subscription?.subscription_expires_at;
      const now = new Date();
      const startsAt = previousExpiry && new Date(previousExpiry).getTime() > now.getTime()
        ? new Date(previousExpiry)
        : now;
      const expiresAt = new Date(startsAt);
      expiresAt.setMonth(expiresAt.getMonth() + approvedMonths);

      const { data: referralAttribution, error: referralAttributionError } = await (supabaseAdmin as any)
        .from("affiliate_recruitment_attributions")
        .select("recruiter_affiliate_id,status,created_at")
        .eq("referred_user_id", userId)
        .maybeSingle();
      if (referralAttributionError) throw new Error(referralAttributionError.message);
      // A captured signup link is only a candidate. Recruiter association
      // and rewards begin after explicit administrative confirmation.
      const recruiterId = referralAttribution?.status === "reviewed"
        ? referralAttribution.recruiter_affiliate_id
        : null;

      const { data: existingAffiliate, error: existingAffiliateError } = await (supabaseAdmin as any)
        .from("affiliates")
        .select("id,user_id,code,status,block_reason,recruited_by_affiliate_id,recruitment_locked,subscription_started_at")
        .eq("user_id", userId)
        .maybeSingle();
      if (existingAffiliateError) throw new Error(existingAffiliateError.message);

      if (existingAffiliate) {
        const { error: affiliateUpdateError } = await (supabaseAdmin as any)
          .from("affiliates")
          .update({
            status: existingAffiliate.block_reason ? existingAffiliate.status : "active",
            block_reason: existingAffiliate.block_reason || null,
            subscription_expires_at: expiresAt.toISOString(),
            subscription_months: approvedMonths,
            ...(!existingAffiliate.recruitment_locked && !existingAffiliate.recruited_by_affiliate_id && recruiterId ? { recruited_by_affiliate_id: recruiterId, recruited_at: referralAttribution?.created_at ?? reviewedAt, recruitment_locked: true } : {}),
            subscription_started_at: existingAffiliate.subscription_started_at || startsAt.toISOString(),
          })
          .eq("id", existingAffiliate.id);
        if (affiliateUpdateError) throw new Error(affiliateUpdateError.message);
      } else {
        const code = "BIE" + crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase();
        const { error: affiliateInsertError } = await (supabaseAdmin as any)
          .from("affiliates")
          .insert({
            user_id: userId, code, status: "active",
            subscription_started_at: startsAt.toISOString(),
            subscription_expires_at: expiresAt.toISOString(),
            subscription_months: approvedMonths,
            ...(recruiterId ? { recruited_by_affiliate_id: recruiterId, recruited_at: referralAttribution?.created_at ?? reviewedAt, recruitment_locked: true } : {}),
          });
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
      nextMessage = `Adesão de afiliado aprovada: ${requestMetadata["full_name"] || "Utilizador"} — ${approvedMonths} mês(es).`;
    } else {
      updatedMetadata = { ...updatedMetadata, status: "rejected" };
      nextMessage = `Pedido de adesão ao programa de afiliados rejeitado: ${requestMetadata["full_name"] || "Utilizador"}.`;
    }

    const { error: updateError } = await (supabaseAdmin as any)
      .from("notifications")
      .update({ metadata: updatedMetadata, message: nextMessage, read: false })
      .eq("id", data.requestId)
      .eq("type", AFFILIATE_SUBSCRIPTION_NOTIFICATION_TYPE);
    if (updateError) throw new Error(updateError.message);
    return { ok: true };
  });


export const getAffiliateProgramSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabaseAdmin = await getAdminClient();
    await assertAdmin(supabaseAdmin, context.userId);
    const { data, error } = await (supabaseAdmin as any)
      .from("affiliate_program_settings")
      .select("minimum_payout_kz,daily_payout_limit_kz,referral_reward_percent,referral_reward_months,processing_hours_min,processing_hours_max,updated_at")
      .eq("id", true)
      .single();
    if (error) throw new Error(error.message);
    return data;
  });

export const saveAffiliateProgramSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    minimumPayoutKz: z.number().min(0).max(100000000),
    dailyPayoutLimitKz: z.number().positive().max(100000000),
    referralRewardPercent: z.number().min(0).max(100),
    referralRewardMonths: z.number().int().min(1).max(36),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const supabaseAdmin = await getAdminClient();
    await assertAdmin(supabaseAdmin, context.userId);
    const { error } = await (context.supabase as any).rpc("save_affiliate_program_settings", {
      _minimum: data.minimumPayoutKz,
      _daily_limit: data.dailyPayoutLimitKz,
      _reward_percent: data.referralRewardPercent,
      _reward_months: data.referralRewardMonths,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const setAffiliateStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    affiliateId: z.string().uuid(),
    status: z.enum(["active", "suspended"]),
    reason: z.string().trim().max(500).default(""),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const supabaseAdmin = await getAdminClient();
    await assertAdmin(supabaseAdmin, context.userId);
    if (data.status === "suspended" && !data.reason.trim()) {
      throw new Error("Indica o motivo do bloqueio.");
    }
    const { error } = await (context.supabase as any).rpc("set_affiliate_status", {
      _affiliate_id: data.affiliateId,
      _status: data.status,
      _reason: data.reason,
    });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getAdminAffiliateOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabaseAdmin = await getAdminClient();
    await assertAdmin(supabaseAdmin, context.userId);
    const { data: affiliates, error: affiliatesError } = await (supabaseAdmin as any)
      .from("affiliates")
      .select("id,user_id,code,status,created_at,subscription_started_at,subscription_expires_at,recruited_by_affiliate_id,block_reason")
      .eq("affiliate_type", "user")
      .order("created_at", { ascending: false })
      .limit(1000);
    if (affiliatesError) throw new Error(affiliatesError.message);
    const ids = (affiliates ?? []).map((a: any) => a.id);
    const userIds = (affiliates ?? []).map((a: any) => a.user_id).filter(Boolean);
    const [profilesResult, commissionsResult, clicksResult, payoutsResult, rewardsResult, recruitsResult, allocationsResult, rewardAllocationsResult] = await Promise.all([
      userIds.length ? supabaseAdmin.from("profiles").select("id,full_name,phone").in("id", userIds) : Promise.resolve({ data: [], error: null }),
      ids.length ? (supabaseAdmin as any).from("affiliate_commissions").select("id,affiliate_id,amount_kz,status").in("affiliate_id", ids).limit(20000) : Promise.resolve({ data: [], error: null }),
      ids.length ? (supabaseAdmin as any).from("affiliate_clicks").select("affiliate_id").in("affiliate_id", ids).limit(50000) : Promise.resolve({ data: [], error: null }),
      ids.length ? (supabaseAdmin as any).from("affiliate_payout_requests").select("id,affiliate_id,amount_kz,status,requested_at").in("affiliate_id", ids).limit(10000) : Promise.resolve({ data: [], error: null }),
      ids.length ? (supabaseAdmin as any).from("affiliate_recruitment_rewards").select("id,recruiter_affiliate_id,reward_amount_kz,status").in("recruiter_affiliate_id", ids).limit(20000) : Promise.resolve({ data: [], error: null }),
      ids.length ? (supabaseAdmin as any).from("affiliate_recruitment_attributions").select("recruiter_affiliate_id,referred_user_id,status").in("recruiter_affiliate_id", ids).limit(20000) : Promise.resolve({ data: [], error: null }),
      ids.length ? (supabaseAdmin as any).from("affiliate_payout_allocations").select("commission_id,amount_kz,status").limit(50000) : Promise.resolve({ data: [], error: null }),
      ids.length ? (supabaseAdmin as any).from("affiliate_payout_allocations").select("recruitment_reward_id,amount_kz,status").limit(50000) : Promise.resolve({ data: [], error: null }),
    ]);
    for (const result of [profilesResult, commissionsResult, clicksResult, payoutsResult, rewardsResult, recruitsResult, allocationsResult, rewardAllocationsResult]) {
      if (result.error) throw new Error(result.error.message);
    }

    const { data: approvedSubscriptionRows, error: approvedSubscriptionError } = await (supabaseAdmin as any)
      .from("notifications")
      .select("metadata,created_at")
      .eq("type", AFFILIATE_SUBSCRIPTION_NOTIFICATION_TYPE)
      .contains("metadata", { status: "approved" })
      .order("created_at", { ascending: false })
      .limit(2000);
    if (approvedSubscriptionError) throw new Error(approvedSubscriptionError.message);
    const membershipByUser = new Map<string,Record<string,any>>();
    for (const row of approvedSubscriptionRows ?? []) {
      const metadata = subscriptionMetadata(row.metadata);
      const userId = String(metadata["user_id"] || "");
      if (userId && !membershipByUser.has(userId)) membershipByUser.set(userId, metadata);
    }
    const profileMap = new Map((profilesResult.data ?? []).map((p: any) => [p.id, p]));
    const commissionRows = commissionsResult.data ?? [];
    const clickCounts = new Map<string, number>();
    for (const row of clicksResult.data ?? []) clickCounts.set(row.affiliate_id, (clickCounts.get(row.affiliate_id) ?? 0) + 1);
    const payoutRows = payoutsResult.data ?? [];
    const rewardRows = rewardsResult.data ?? [];
    const recruitRows = recruitsResult.data ?? [];
    const allocations = allocationsResult.data ?? [];
    const affiliatesWithMetrics = (affiliates ?? []).map((a: any) => {
      const approvedMembership = membershipByUser.get(a.user_id) ?? {};
      const membershipStartedAt = a.subscription_started_at || approvedMembership["subscription_started_at"] || null;
      const membershipExpiresAt = a.subscription_expires_at || approvedMembership["subscription_expires_at"] || null;
      const membershipMonths = a.subscription_months || approvedMembership["approved_months"] || null;
      const ownCommissions = commissionRows.filter((r: any) => r.affiliate_id === a.id);
      const ownRewards = rewardRows.filter((r: any) => r.recruiter_affiliate_id === a.id);
      const ownPayouts = payoutRows.filter((r: any) => r.affiliate_id === a.id);
      const ownCommissionAllocations = allocations.filter((r: any) => r.commission_id && ownCommissions.some((c: any) => c.id === r.commission_id));
      const ownRewardAllocations = (rewardAllocationsResult.data ?? []).filter((r: any) => r.recruitment_reward_id && ownRewards.some((rw: any) => rw.id === r.recruitment_reward_id));
      const rewardAvailable = ownRewards.reduce((sum: number, rw: any) => {
        if (!["disponivel", "solicitada"].includes(rw.status)) return sum;
        const used = ownRewardAllocations.filter((a: any) => a.recruitment_reward_id === rw.id && ["reserved", "paid"].includes(a.status)).reduce((v: number, a: any) => v + Number(a.amount_kz), 0);
        return sum + Math.max(0, Number(rw.reward_amount_kz) - used);
      }, 0);
      const available = ownCommissions.reduce((sum: number, c: any) => {
        if (!["disponivel", "solicitada"].includes(c.status)) return sum;
        const used = ownCommissionAllocations.filter((a: any) => a.commission_id === c.id && ["reserved", "paid"].includes(a.status)).reduce((v: number, a: any) => v + Number(a.amount_kz), 0);
        return sum + Math.max(0, Number(c.amount_kz) - used);
      }, 0);
      const requested = ownCommissionAllocations.filter((a: any) => a.status === "reserved").reduce((sum: number, a: any) => sum + Number(a.amount_kz), 0);
      const paid = ownCommissions.reduce((sum: number, c: any) => {
        if (c.status === "paga") return sum + Number(c.amount_kz);
        return sum + ownCommissionAllocations.filter((a: any) => a.commission_id === c.id && a.status === "paid").reduce((v: number, a: any) => v + Number(a.amount_kz), 0);
      }, 0);
      const rewardRequested = ownRewardAllocations.filter((a: any) => a.status === "reserved").reduce((sum: number, a: any) => sum + Number(a.amount_kz), 0);
      const rewardPaid = ownRewards.reduce((sum: number, rw: any) => {
        if (rw.status === "paga") return sum + Number(rw.reward_amount_kz);
        return sum + ownRewardAllocations.filter((a: any) => a.recruitment_reward_id === rw.id && a.status === "paid").reduce((v: number, a: any) => v + Number(a.amount_kz), 0);
      }, 0);
      const pending = ownCommissions.filter((c: any) => c.status === "aguarda_entrega").reduce((sum: number, c: any) => sum + Number(c.amount_kz), 0);
      const payoutPending = ownPayouts.filter((p: any) => ["em_analise", "em_processamento"].includes(p.status)).reduce((sum: number, p: any) => sum + Number(p.amount_kz), 0);
      const profile = profileMap.get(a.user_id) as any;
      return {
        ...a,
        full_name: profile?.full_name || "Afiliado",
        phone: profile?.phone || "",
        subscription_started_at: membershipStartedAt,
        subscription_expires_at: membershipExpiresAt,
        subscription_months: membershipMonths,
        clicks: clickCounts.get(a.id) ?? 0,
        sales: ownCommissions.filter((c: any) => c.status !== "anulada").length,
        commissions_total: ownCommissions.filter((c: any) => c.status !== "anulada").reduce((sum: number, c: any) => sum + Number(c.amount_kz), 0),
        available_kz: available + rewardAvailable,
        pending_kz: pending,
        paid_kz: paid + rewardPaid,
        payout_pending_kz: payoutPending,
        requested_kz: requested + rewardRequested,
        recruited_count: recruitRows.filter((r: any) => r.recruiter_affiliate_id === a.id).length,
        reward_total_kz: ownRewards.filter((r: any) => r.status !== "anulada").reduce((sum: number, r: any) => sum + Number(r.reward_amount_kz), 0),
      };
    });
    const allPayouts = payoutRows;
    const pendingSubscriptions = await (supabaseAdmin as any).from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("type", AFFILIATE_SUBSCRIPTION_NOTIFICATION_TYPE)
      .contains("metadata", { status: "pending" });
    if (pendingSubscriptions.error) throw new Error(pendingSubscriptions.error.message);
    const allCommissions = commissionRows;
    const allRewards = rewardRows;
    return {
      affiliates: affiliatesWithMetrics,
      metrics: {
        total: affiliatesWithMetrics.length,
        active: affiliatesWithMetrics.filter((a: any) => a.status === "active" && !!a.subscription_expires_at && new Date(a.subscription_expires_at).getTime() > Date.now()).length,
        blocked: affiliatesWithMetrics.filter((a: any) => a.status === "suspended").length,
        pendingApprovals: pendingSubscriptions.count ?? 0,
        commissionsGenerated: allCommissions.filter((c: any) => c.status !== "anulada").reduce((sum: number, c: any) => sum + Number(c.amount_kz), 0)
          + allRewards.filter((r: any) => r.status !== "anulada").reduce((sum: number, r: any) => sum + Number(r.reward_amount_kz), 0),
        available: affiliatesWithMetrics.reduce((sum: number, a: any) => sum + Number(a.available_kz), 0),
        pendingDelivery: allCommissions.filter((c: any) => c.status === "aguarda_entrega").reduce((sum: number, c: any) => sum + Number(c.amount_kz), 0),
        payoutPending: allPayouts.filter((p: any) => ["em_analise", "em_processamento"].includes(p.status)).reduce((sum: number, p: any) => sum + Number(p.amount_kz), 0),
        paid: allPayouts.filter((p: any) => p.status === "pago").reduce((sum: number, p: any) => sum + Number(p.amount_kz), 0),
      },
    };
  });

export const getAdminAffiliateDetails = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ affiliateId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const supabaseAdmin = await getAdminClient();
    await assertAdmin(supabaseAdmin, context.userId);
    const { data: affiliate, error } = await (supabaseAdmin as any).from("affiliates")
      .select("id,user_id,code,status,created_at,subscription_started_at,subscription_expires_at,subscription_months,recruited_by_affiliate_id,block_reason")
      .eq("id", data.affiliateId).eq("affiliate_type", "user").maybeSingle();
    if (error) throw new Error(error.message);
    if (!affiliate) throw new Error("Afiliado não encontrado.");
    const approvedMembership = await getLatestApprovedAffiliateSubscription(supabaseAdmin, affiliate.user_id);
    const affiliateWithMembership = {
      ...affiliate,
      subscription_started_at: affiliate.subscription_started_at || approvedMembership?.subscription?.subscription_started_at || null,
      subscription_expires_at: affiliate.subscription_expires_at || approvedMembership?.subscription?.subscription_expires_at || null,
      subscription_months: affiliate.subscription_months || approvedMembership?.subscription?.approved_months || null,
    };
    const [profileResult, commissionsResult, payoutsResult, rewardsResult, referralsResult, historyResult, clicksResult] = await Promise.all([
      supabaseAdmin.from("profiles").select("id,full_name,phone,municipality").eq("id", affiliate.user_id).maybeSingle(),
      (supabaseAdmin as any).from("affiliate_commissions").select("id,product_name_snapshot,quantity,base_amount_kz,percent,amount_kz,status,created_at,delivered_at,paid_at,sales(amount)").eq("affiliate_id",affiliate.id).order("created_at",{ascending:false}).limit(1000),
      (supabaseAdmin as any).from("affiliate_payout_requests").select("id,amount_kz,status,note,admin_note,requested_at,reviewed_at,payment_date,payment_reference,payment_observation").eq("affiliate_id",affiliate.id).order("requested_at",{ascending:false}).limit(500),
      (supabaseAdmin as any).from("affiliate_recruitment_rewards").select("id,recruited_affiliate_id,source_commission_id,eligible_commission_amount_kz,percent,reward_amount_kz,status,reward_window_started_at,reward_window_expires_at,created_at,paid_at").eq("recruiter_affiliate_id",affiliate.id).order("created_at",{ascending:false}).limit(1000),
      (supabaseAdmin as any).from("affiliate_recruitment_attributions").select("id,referred_user_id,status,created_at,referral_code_snapshot,review_note").eq("recruiter_affiliate_id",affiliate.id).order("created_at",{ascending:false}).limit(1000),
      (supabaseAdmin as any).from("affiliate_status_history").select("old_status,new_status,reason,changed_at,changed_by").eq("affiliate_id",affiliate.id).order("changed_at",{ascending:false}).limit(100),
      (supabaseAdmin as any).from("affiliate_clicks").select("id",{count:"exact",head:true}).eq("affiliate_id",affiliate.id),
    ]);
    for (const result of [profileResult,commissionsResult,payoutsResult,rewardsResult,referralsResult,historyResult,clicksResult]) if (result.error) throw new Error(result.error.message);
    const payoutIds=(payoutsResult.data??[]).map((r:any)=>r.id);
    const payoutHistoryResult=payoutIds.length
      ? await (supabaseAdmin as any).from("affiliate_payout_status_history")
          .select("id,payout_request_id,old_status,new_status,note,changed_at,changed_by")
          .in("payout_request_id",payoutIds).order("changed_at",{ascending:false})
      : {data:[],error:null};
    if(payoutHistoryResult.error)throw new Error(payoutHistoryResult.error.message);
    const referredIds=(referralsResult.data??[]).map((r:any)=>r.referred_user_id);
    const [refProfiles,refAffiliates]=await Promise.all([
      referredIds.length?supabaseAdmin.from("profiles").select("id,full_name").in("id",referredIds):Promise.resolve({data:[],error:null}),
      referredIds.length?(supabaseAdmin as any).from("affiliates").select("id,user_id,code,status,subscription_expires_at").in("user_id",referredIds):Promise.resolve({data:[],error:null}),
    ]);
    if(refProfiles.error)throw new Error(refProfiles.error.message);
    if(refAffiliates.error)throw new Error(refAffiliates.error.message);
    const pMap=new Map((refProfiles.data??[]).map((p:any)=>[p.id,p]));
    const aMap=new Map((refAffiliates.data??[]).map((a:any)=>[a.user_id,a]));
    return {
      affiliate:affiliateWithMembership,profile:profileResult.data,clicks:clicksResult.count??0,
      commissions:commissionsResult.data??[],payouts:payoutsResult.data??[],payoutStatusHistory:payoutHistoryResult.data??[],
      rewards:rewardsResult.data??[],statusHistory:historyResult.data??[],
      referrals:(referralsResult.data??[]).map((r:any)=>({ ...r,profile:pMap.get(r.referred_user_id),affiliate:aMap.get(r.referred_user_id)??null })),
    };
  });

export const getAdminAffiliateRecruitment = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const supabaseAdmin = await getAdminClient();
    await assertAdmin(supabaseAdmin, context.userId);
    const { data: rows, error } = await (supabaseAdmin as any).from("affiliate_recruitment_attributions")
      .select("id,referred_user_id,recruiter_affiliate_id,referral_code_snapshot,status,review_note,created_at,reviewed_at,reviewed_by")
      .order("created_at",{ascending:false}).limit(1000);
    if(error)throw new Error(error.message);
    const userIds=[...new Set<string>((rows??[]).flatMap((r:any)=>[r.referred_user_id]).filter((id: unknown): id is string => typeof id === "string" && id.length > 0))];
    const affiliateIds=[...new Set<string>((rows??[]).flatMap((r:any)=>[r.recruiter_affiliate_id]).filter((id: unknown): id is string => typeof id === "string" && id.length > 0))];
    const [profiles,recruiterAffiliates,recruitedAffiliates]=await Promise.all([
      userIds.length?supabaseAdmin.from("profiles").select("id,full_name,phone").in("id",userIds):Promise.resolve({data:[],error:null}),
      affiliateIds.length?(supabaseAdmin as any).from("affiliates").select("id,user_id,code,status").in("id",affiliateIds):Promise.resolve({data:[],error:null}),
      userIds.length?(supabaseAdmin as any).from("affiliates").select("id,user_id,code,status,subscription_started_at,subscription_expires_at").in("user_id",userIds):Promise.resolve({data:[],error:null}),
    ]);
    for(const result of [profiles,recruiterAffiliates,recruitedAffiliates])if(result.error)throw new Error(result.error.message);
    const recruitedAffiliateIds=(recruitedAffiliates.data??[]).map((a:any)=>a.id);
    const rewardsResult=recruitedAffiliateIds.length
      ? await (supabaseAdmin as any).from("affiliate_recruitment_rewards")
          .select("id,recruited_affiliate_id,eligible_commission_amount_kz,percent,reward_amount_kz,status,reward_window_started_at,reward_window_expires_at,created_at,paid_at")
          .in("recruited_affiliate_id",recruitedAffiliateIds)
      : {data:[],error:null};
    if(rewardsResult.error)throw new Error(rewardsResult.error.message);
    const pMap=new Map((profiles.data??[]).map((p:any)=>[p.id,p]));
    const recruiterMap=new Map((recruiterAffiliates.data??[]).map((a:any)=>[a.id,a]));
    const recruitedMap=new Map((recruitedAffiliates.data??[]).map((a:any)=>[a.user_id,a]));
    const rMap=new Map<string,any[]>();
    for(const reward of rewardsResult.data??[]){const list=rMap.get(reward.recruited_affiliate_id)??[];list.push(reward);rMap.set(reward.recruited_affiliate_id,list);}
    return (rows??[]).map((r:any)=>{
      const recruitedAffiliate=recruitedMap.get(r.referred_user_id) as any;
      return {
        ...r,
        referred_profile:pMap.get(r.referred_user_id)??null,
        recruiter:recruiterMap.get(r.recruiter_affiliate_id)??null,
        recruited_affiliate:recruitedAffiliate??null,
        rewards:recruitedAffiliate?rMap.get(recruitedAffiliate.id)??[]:[],
      };
    });
  });

export const reviewAffiliateRecruitmentAttribution = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    attributionId: z.string().uuid(),
    decision: z.enum(["reviewed","suspicious","rejected"]),
    note: z.string().trim().max(500).default(""),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const supabaseAdmin = await getAdminClient();
    await assertAdmin(supabaseAdmin, context.userId);
    const { data: attribution, error } = await (supabaseAdmin as any).from("affiliate_recruitment_attributions")
      .select("id,referred_user_id,recruiter_affiliate_id,status")
      .eq("id",data.attributionId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!attribution) throw new Error("Referência de recrutamento não encontrada.");
    if (attribution.status === "rejected") {
      throw new Error("Esta referência já foi rejeitada e não pode ser reactivada por esta acção.");
    }

    const { data: recruitedAffiliate, error: affiliateError } = await (supabaseAdmin as any)
      .from("affiliates").select("id,recruited_by_affiliate_id")
      .eq("user_id", attribution.referred_user_id).maybeSingle();
    if (affiliateError) throw new Error(affiliateError.message);

    const rewardsResult = recruitedAffiliate
      ? await (supabaseAdmin as any).from("affiliate_recruitment_rewards")
          .select("id")
          .eq("recruited_affiliate_id", recruitedAffiliate.id)
      : { data: [], error: null };
    if (rewardsResult.error) throw new Error(rewardsResult.error.message);
    const rewardIds = (rewardsResult.data ?? []).map((row: any) => row.id);

    if (rewardIds.length && data.decision !== "reviewed") {
      const { data: allocations, error: allocationError } = await (supabaseAdmin as any)
        .from("affiliate_payout_allocations")
        .select("id,status")
        .in("recruitment_reward_id", rewardIds)
        .in("status", ["reserved", "paid"]);
      if (allocationError) throw new Error(allocationError.message);
      if ((allocations ?? []).length) {
        throw new Error("Esta referência já tem recompensas reservadas ou pagas. Resolve primeiro os levantamentos associados; não é seguro alterar a atribuição.");
      }
    }

    if (data.decision === "rejected" && recruitedAffiliate) {
      const { error: rewardsError } = await (supabaseAdmin as any)
        .from("affiliate_recruitment_rewards")
        .update({ status: "anulada" })
        .eq("recruited_affiliate_id", recruitedAffiliate.id)
        .in("status", ["disponivel", "aguarda_confirmacao"]);
      if (rewardsError) throw new Error(rewardsError.message);
    } else if (data.decision === "suspicious" && recruitedAffiliate) {
      // Hold unpaid referral rewards while the administrator investigates.
      const { error: holdError } = await (supabaseAdmin as any)
        .from("affiliate_recruitment_rewards")
        .update({ status: "aguarda_confirmacao" })
        .eq("recruited_affiliate_id", recruitedAffiliate.id)
        .eq("status", "disponivel");
      if (holdError) throw new Error(holdError.message);
    }

    if (data.decision === "suspicious" || data.decision === "rejected") {
      if (recruitedAffiliate?.recruited_by_affiliate_id === attribution.recruiter_affiliate_id) {
        const { error: detachError } = await (supabaseAdmin as any)
          .from("affiliates")
          .update({ recruited_by_affiliate_id: null })
          .eq("id", recruitedAffiliate.id)
          .eq("recruited_by_affiliate_id", attribution.recruiter_affiliate_id);
        if (detachError) throw new Error(detachError.message);
      }
    } else if (data.decision === "reviewed" && recruitedAffiliate) {
      if (recruitedAffiliate.recruited_by_affiliate_id
        && recruitedAffiliate.recruited_by_affiliate_id !== attribution.recruiter_affiliate_id) {
        throw new Error("Este afiliado já está associado a outro recrutador. A atribuição não pode ser substituída.");
      }
      if (!recruitedAffiliate.recruited_by_affiliate_id) {
        const { error: attachError } = await (supabaseAdmin as any)
          .from("affiliates")
          .update({ recruited_by_affiliate_id: attribution.recruiter_affiliate_id, recruitment_locked: true })
          .eq("id", recruitedAffiliate.id);
        if (attachError) throw new Error(attachError.message);
      }
      const { error: releaseError } = await (supabaseAdmin as any)
        .from("affiliate_recruitment_rewards")
        .update({ status: "disponivel" })
        .eq("recruited_affiliate_id", recruitedAffiliate.id)
        .eq("status", "aguarda_confirmacao");
      if (releaseError) throw new Error(releaseError.message);
    }

    const { error: updateError } = await (supabaseAdmin as any).from("affiliate_recruitment_attributions")
      .update({status:data.decision,review_note:data.note,reviewed_by:context.userId,reviewed_at:new Date().toISOString()})
      .eq("id",data.attributionId);
    if(updateError)throw new Error(updateError.message);
    return {ok:true};
  });
