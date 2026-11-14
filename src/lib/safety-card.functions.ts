import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import {
  adminDataSchema,
  manageCardSchema,
  manualHolderInputSchema,
  manualHolderSchema,
  ownerCardSchema,
  publicCardSchema,
} from "./safety-card.schemas";

export const verifySafetyCard = createServerFn({ method: "GET" })
  .inputValidator((value: unknown) => z.object({ token: z.string().max(256) }).parse(value))
  .handler(async ({ data }) => {
    setResponseHeader("Cache-Control", "no-store");
    setResponseHeader("Referrer-Policy", "no-referrer");
    if (!/^[a-f0-9]{64}$/.test(data.token))
      return publicCardSchema.parse({ status: "NÃO ENCONTRADO" });
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    const url = process.env["SUPABASE_URL"];
    if (!key || !url) throw new Error("Verificação temporariamente indisponível.");
    const client = createClient<Database>(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const headers = new Headers(init?.headers);
          if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`)
            headers.delete("Authorization");
          headers.set("apikey", key);
          return fetch(input, { ...init, headers });
        },
      },
    });
    const { data: result, error } = await client.rpc("verify_safety_card", { _token: data.token });
    if (error) throw new Error("Não foi possível confirmar o cartão. Tenta novamente.");
    return publicCardSchema.parse(result);
  });

export const getMySafetyCards = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { data, error } = await context.supabase.rpc("my_safety_cards");
    if (error) throw new Error("Não foi possível consultar os teus cartões.");
    return z.array(ownerCardSchema).parse(data);
  });

export const getAdminSafetyCards = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { data: allowed, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError) throw new Error(`Falha ao validar permissões administrativas: ${roleError.message}`);
    if (!allowed) throw new Error("Acesso reservado ao administrador.");

    // Keep the original cards RPC as the source of truth. Manual-holder
    // management is loaded independently so it can never hide existing cards.
    const { data, error } = await context.supabase.rpc("admin_safety_cards");
    if (error) {
      const detail = [error.code, error.message, error.details, error.hint]
        .filter((part): part is string => Boolean(part))
        .join(" — ");
      throw new Error(`Falha na consulta admin_safety_cards: ${detail}`);
    }

    const parsed = adminDataSchema.safeParse(data);
    if (!parsed.success) {
      const detail = parsed.error.issues
        .map((issue) => `${issue.path.join(".") || "resposta"}: ${issue.message}`)
        .join("; ");
      throw new Error(`A base de dados respondeu, mas os dados dos cartões não correspondem ao formato esperado: ${detail}`);
    }

    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as UntypedRpc;
    const { data: manualHolders, error: manualError } = await rpc("admin_safety_manual_holders");
    if (manualError) {
      // Existing cards must remain visible even if the optional manual-holder
      // endpoint has not yet been deployed.
      return parsed.data;
    }
    const manualParsed = z.array(manualHolderSchema).safeParse(manualHolders);
    return {
      ...parsed.data,
      manual_holders: manualParsed.success ? manualParsed.data : [],
    };
  });
export const manageSafetyCard = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => manageCardSchema.parse(value))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { data: allowed, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError || !allowed) throw new Error("Acesso reservado ao administrador.");
    const { data: result, error } = await context.supabase.rpc("manage_safety_card", {
      _action: data.action,
      ...(data.category ? { _category: data.category } : {}),
      ...(data.holder ? { _holder: data.holder } : {}),
      ...(data.card ? { _card: data.card } : {}),
    });
    if (error) throw new Error("Acção recusada. Confirma a elegibilidade e o estado do cartão.");
    return publicCardSchema.parse(result);
  });


// The new manual-holder RPCs are not yet in the generated types until the migration is applied.
type UntypedRpc = (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;

export const createManualSafetyHolder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => manualHolderInputSchema.parse(value))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { data: allowed, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError || !allowed) throw new Error("Acesso reservado ao administrador.");
    const isDriver = data.category === "motorista";
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as UntypedRpc;
    const { data: id, error } = await rpc("admin_save_manual_holder", {
      _category: data.category,
      _full_name: data.fullName,
      _bi_number: data.biNumber,
      _province: data.province,
      _municipality: data.municipality,
      _phone: data.phone || null,
      _identity_confirmed: data.identityConfirmed,
      _vehicle_type: isDriver ? data.vehicleType : null,
      _vehicle_make: isDriver ? data.vehicleMake : null,
      _vehicle_model: isDriver ? data.vehicleModel : null,
      _vehicle_color: isDriver ? data.vehicleColor : null,
      _vehicle_plate: isDriver ? data.vehiclePlate : null,
      _documents_confirmed: isDriver && data.documentsConfirmed,
      _approved: isDriver && data.approved,
    });
    if (error) {
      if (/BI/.test(error.message)) throw new Error("Já existe um titular presencial com este BI nesta categoria.");
      if (/Município/.test(error.message)) throw new Error("Escolhe uma província e município válidos.");
      throw new Error("Não foi possível registar o titular. Confirma os dados.");
    }
    return { id: z.string().uuid().parse(id) };
  });

export const setManualSafetyHolderStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) =>
    z.object({ holder: z.string().uuid(), status: z.enum(["activo", "suspenso"]) }).parse(value),
  )
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { data: allowed, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError || !allowed) throw new Error("Acesso reservado ao administrador.");
    const rpc = context.supabase.rpc.bind(context.supabase) as unknown as UntypedRpc;
    const { error } = await rpc("admin_set_manual_holder_status", { _holder: data.holder, _status: data.status });
    if (error) throw new Error("Não foi possível actualizar o titular.");
    return { ok: true };
  });

// Resolve a verified card for the authenticated Mototaxi flow.
// Private holder/user identifiers are returned only to a signed-in user and
// only for an active, unexpired card belonging to another person.
export const resolveSafetyCardForRide = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) }).parse(value))
  .handler(async ({ data, context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: card, error } = await supabaseAdmin
      .from("safety_cards")
      .select("*")
      .eq("token_hash", await (async () => {
        const bytes = new TextEncoder().encode(data.token);
        const digest = await crypto.subtle.digest("SHA-256", bytes);
        return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
      })())
      .maybeSingle();
    if (error) throw new Error("Não foi possível localizar o cartão.");
    // In-person cards (no account) are identification only and can never start a QR trip.
    const source = (card as { holder_source?: string } | null)?.holder_source ?? "conta";
    if (card && (source !== "conta" || !card.user_id))
      throw new Error("Este cartão é apenas de identificação presencial. O titular precisa de conta para iniciar viagem pelo QR.");
    if (!card || card.status !== "ACTIVO" || new Date(card.expires_at).getTime() <= Date.now())
      throw new Error("Este cartão não está activo ou expirou.");
    if (card.user_id === context.userId) throw new Error("Lê o cartão da outra pessoa, não o teu próprio cartão.");

    if (card.category === "motorista") {
      const { data: driver, error: driverError } = await supabaseAdmin
        .from("mototaxi_drivers")
        .select("id,user_id,full_name,phone,vehicle_type,approval_status,is_available,lat,lng,municipality")
        .eq("id", card.holder_id).maybeSingle();
      if (driverError || !driver || driver.user_id !== card.user_id || driver.approval_status !== "aprovado")
        throw new Error("O cadastro deste motorista já não está elegível.");
      return { category: "motorista" as const, holderId: driver.id, userId: driver.user_id, name: driver.full_name, phone: driver.phone, vehicleType: driver.vehicle_type, available: driver.is_available, lat: driver.lat, lng: driver.lng, municipality: driver.municipality };
    }

    const { data: passenger, error: passengerError } = await supabaseAdmin
      .from("mototaxi_passengers")
      .select("id,user_id,full_name,phone,bi_status")
      .eq("id", card.holder_id).maybeSingle();
    if (passengerError || !passenger || passenger.user_id !== card.user_id || passenger.bi_status !== "verificado")
      throw new Error("O cadastro deste passageiro já não está elegível.");
    return { category: "passageiro" as const, holderId: passenger.id, userId: passenger.user_id, name: passenger.full_name, phone: passenger.phone };
  });
