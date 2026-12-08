import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

async function assertCompanyServicesAdmin(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Apenas o administrador pode gerir o Bazar do Bié Serviços.");
}
async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}
export const getCompanyServicesAdminData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertCompanyServicesAdmin(context);
    const client = await db();
    const [categories, services, requests, coverage, municipalities] = await Promise.all([
      client.from("service_categories").select("*").order("sort_order").order("name"),
      client.from("company_services").select("*,service_categories(name)").order("sort_order").order("title"),
      client.from("company_service_requests").select("*").order("created_at", { ascending: false }).limit(300),
      client.from("company_service_coverage").select("*").order("province").order("municipality"),
      client.from("municipalities").select("name,province").eq("country", "Angola").eq("active", true).order("province").order("name"),
    ]);
    for (const result of [categories, services, requests, coverage, municipalities]) if (result.error) throw new Error(result.error.message);
    const ids = (requests.data ?? []).map((r: any) => r.id);
    const events = ids.length ? await client.from("company_service_request_events").select("*").in("request_id", ids).order("created_at", { ascending: false }) : { data: [], error: null };
    if (events.error) throw new Error(events.error.message);
    return { categories: categories.data ?? [], services: services.data ?? [], requests: requests.data ?? [], events: events.data ?? [], coverage: coverage.data ?? [], municipalities: municipalities.data ?? [] };
  });

const categoryInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(100),
  slug: z.string().trim().min(2).max(120).regex(/^[a-z0-9-]+$/),
  description: z.string().max(500).default(""),
  image_url: z.string().max(2000).default(""),
  active: z.boolean().default(true),
  sort_order: z.number().int().min(0).max(10000).default(0),
});
export const saveCompanyServiceCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => categoryInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertCompanyServicesAdmin(context);
    const client = await db();
    const { id, ...values } = data;
    const query = id ? client.from("service_categories").update(values).eq("id", id) : client.from("service_categories").insert(values);
    const { error } = await query;
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const serviceInput = z.object({
  id: z.string().uuid().optional(),
  category_id: z.string().uuid().nullable(),
  title: z.string().trim().min(2).max(140),
  slug: z.string().trim().min(2).max(160).regex(/^[a-z0-9-]+$/),
  description: z.string().max(3000).default(""),
  image_url: z.string().max(2000).default(""),
  modalities: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
  pricing_options: z.array(z.object({
    label: z.string().trim().min(1).max(100),
    billing_unit: z.enum(["fixo","hora","dia","semana","mes","execucao","a_partir","orcamento"]),
    amount: z.number().nonnegative().max(100000000).nullable().default(null),
    vehicle_type: z.enum(["carro","motorizada","qualquer"]).nullable().default(null),
    wash_type: z.string().max(100).nullable().default(null),
  })).max(100).default([]),
  price_display_enabled: z.boolean().default(true),
  custom_quote_required: z.boolean().default(false),
  active: z.boolean().default(true),
  sort_order: z.number().int().min(0).max(10000).default(0),
  coverage: z.array(z.object({
    province: z.string().trim().min(2).max(100),
    municipality: z.string().trim().min(2).max(100).nullable().default(null),
  })).max(326).default([]),
});
export const saveCompanyService = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => serviceInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertCompanyServicesAdmin(context);
    const client = await db();
    const { id, coverage, ...values } = data;
    const saved = id
      ? await client.from("company_services").update({ ...values, updated_at: new Date().toISOString() }).eq("id", id).select("id").single()
      : await client.from("company_services").insert(values).select("id").single();
    if (saved.error) throw new Error(saved.error.message);
    const serviceId = saved.data.id;
    const { error: deleteError } = await client.from("company_service_coverage").delete().eq("service_id", serviceId);
    if (deleteError) throw new Error(deleteError.message);
    if (coverage.length) {
      const rows = coverage.map((area) => ({ service_id: serviceId, province: area.province, municipality: area.municipality }));
      const { error: coverageError } = await client.from("company_service_coverage").insert(rows);
      if (coverageError) throw new Error(coverageError.message);
    }
    return { ok: true, id: serviceId };
  });
export const setCompanyServiceRequestStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    requestId: z.string().uuid(),
    status: z.enum(["novo_pedido","em_analise","orcamento_enviado","aguardando_confirmacao","confirmado","em_execucao","concluido","cancelado"]),
    note: z.string().max(1000).default(""),
    quote: z.number().nonnegative().max(100000000).nullable().optional(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await assertCompanyServicesAdmin(context);
    const client = await db();
    const { data: current, error: readError } = await client.from("company_service_requests").select("status").eq("id", data.requestId).single();
    if (readError) throw new Error(readError.message);
    const { error } = await client.from("company_service_requests").update({
      status: data.status,
      admin_notes: data.note,
      ...(data.quote !== undefined ? { admin_quote: data.quote } : {}),
      updated_at: new Date().toISOString(),
    }).eq("id", data.requestId);
    if (error) throw new Error(error.message);
    if (current.status !== data.status) {
      const { error: eventError } = await client.from("company_service_request_events").insert({
        request_id: data.requestId,
        previous_status: current.status,
        new_status: data.status,
        note: data.note,
        changed_by: context.userId,
      });
      if (eventError) throw new Error(eventError.message);
    }
    return { ok: true };
  });

export const updateCompanyServicePrices = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    serviceId: z.string().uuid(),
    pricing_options: z.array(z.object({
      label: z.string().trim().min(1).max(100),
      billing_unit: z.enum(["fixo","hora","dia","semana","mes","execucao","a_partir","orcamento"]),
      amount: z.number().nonnegative().max(100000000).nullable(),
      vehicle_type: z.enum(["carro","motorizada","qualquer"]).nullable().default(null),
      wash_type: z.string().max(100).nullable().default(null),
    })).max(100),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await assertCompanyServicesAdmin(context);
    const client = await db();
    const { error } = await client.from("company_services").update({
      pricing_options: data.pricing_options,
      updated_at: new Date().toISOString(),
    }).eq("id", data.serviceId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getCompanyServicePricesAdminData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertCompanyServicesAdmin(context);
    const client = await db();
    const { data, error } = await client.from("company_services")
      .select("id,title,pricing_options,price_display_enabled")
      .order("sort_order").order("title");
    if (error) throw new Error(error.message);
    return data ?? [];
  });
