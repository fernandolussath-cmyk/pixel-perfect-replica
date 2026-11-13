import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import {
  adminDataSchema,
  manageCardSchema,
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

export const getAdminSafetyCards = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    setResponseHeader("Cache-Control", "no-store");
    const { data: allowed, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError || !allowed) throw new Error("Acesso reservado ao administrador.");
    const { data, error } = await context.supabase.rpc("admin_safety_cards");
    if (error) throw new Error("Não foi possível consultar os cartões.");
    return adminDataSchema.parse(data);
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
      _category: data.category,
      _holder: data.holder,
      _card: data.card,
    });
    if (error) throw new Error("Acção recusada. Confirma a elegibilidade e o estado do cartão.");
    return publicCardSchema.parse(result);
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
      .select("id,user_id,holder_id,category,status,expires_at")
      .eq("token_hash", await (async () => {
        const bytes = new TextEncoder().encode(data.token);
        const digest = await crypto.subtle.digest("SHA-256", bytes);
        return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
      })())
      .maybeSingle();
    if (error) throw new Error("Não foi possível localizar o cartão.");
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
