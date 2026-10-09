// Módulo Mototáxi (Bazar do Bié) — funções de servidor isoladas.
// Não reutiliza tabelas de produtos/serviços; usa mototaxi_drivers e mototaxi_ride_requests.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { TablesUpdate } from "@/integrations/supabase/types";

const geoLat = z.number().min(-90).max(90);
const geoLng = z.number().min(-180).max(180);

const MAX_DISTANCE_KM = 15;
// Centros aproximados das duas zonas de operação: Cuito e Cunhinga.
const MOTOTAXI_SERVICE_CENTERS = [
  { municipality: "Cuito", lat: -12.3833, lng: 16.9333 },
  { municipality: "Cunhinga", lat: -12.23386, lng: 16.78177 },
] as const;
const LOCATION_FRESH_MINUTES = 15;

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371;
  const toRad = (v: number) => (v * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

async function publicSupabase() {
  const { createClient } = await import("@supabase/supabase-js");
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Configuração do servidor em falta.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
    global: {
      // Chaves novas (sb_publishable_) não são JWTs: envia só apikey.
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
}

// ============ Passageiro (sem conta) ============

export const listNearbyDrivers = createServerFn({ method: "GET" })
  .inputValidator((data: unknown) => z.object({ lat: geoLat, lng: geoLng }).parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .from("mototaxi_drivers")
      .select("id, full_name, phone, photo_path, vehicle_photo_path, vehicle_make, vehicle_model, vehicle_color, vehicle_plate, municipality, rating, trips_count, lat, lng, location_updated_at, approval_status, is_available")
      .eq("approval_status", "aprovado")
      .eq("is_available", true)
      .not("lat", "is", null)
      .not("lng", "is", null);
    if (error) throw new Error(error.message);

    const baseUrl = String(process.env["SUPABASE_URL"] ?? "").replace(/\/$/, "");
    const publicPhoto = (path: string | null | undefined) =>
      path ? `${baseUrl}/storage/v1/object/public/mototaxi-public-photos/${path.split("/").map(encodeURIComponent).join("/")}` : null;

    const nearestServiceCenter = MOTOTAXI_SERVICE_CENTERS
      .map((center) => ({
        ...center,
        distanceKm: haversineKm(data.lat, data.lng, center.lat, center.lng),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm)[0];
    const distanceFromCenterKm = Math.round(nearestServiceCenter.distanceKm * 10) / 10;
    const insideServiceArea = distanceFromCenterKm <= MAX_DISTANCE_KM;

    const drivers = insideServiceArea
      ? (rows ?? [])
          .map((d) => ({
            id: d.id,
            fullName: d.full_name || "Motoqueiro",
            phone: d.phone || "",
            photoUrl: publicPhoto(d.photo_path),
            vehiclePhotoUrl: publicPhoto(d.vehicle_photo_path),
            rating: Number(d.rating ?? 0),
            tripsCount: d.trips_count ?? 0,
            vehicle: {
              make: d.vehicle_make ?? "",
              model: d.vehicle_model ?? "",
              color: d.vehicle_color ?? "",
              plate: d.vehicle_plate ?? "",
            },
            municipality: d.municipality,
            lat: d.lat as number,
            lng: d.lng as number,
            distanceKm: Math.round(haversineKm(data.lat, data.lng, d.lat as number, d.lng as number) * 10) / 10,
          }))
          .filter((d) => d.distanceKm <= MAX_DISTANCE_KM)
          .sort((a, b) => a.distanceKm - b.distanceKm)
          .slice(0, 20)
      : [];

    return {
      drivers,
      serviceArea: {
        municipality: nearestServiceCenter.municipality,
        municipalities: ["Cuito", "Cunhinga"],
        radiusKm: MAX_DISTANCE_KM,
        inside: insideServiceArea,
        distanceFromCenterKm,
      },
    };
  });

const normalizeBi = (value: string) => value.trim().replace(/[^A-Za-z0-9]/g, "").toUpperCase();

const passengerProfileInput = z.object({
  fullName: z.string().trim().min(3, "Indica o nome completo.").max(120),
  phone: z.string().trim().min(6, "Indica um telefone válido.").max(40),
  biNumber: z.string().trim().transform(normalizeBi).refine((value) => /^[A-Z0-9]{14}$/.test(value), "O número do BI deve conter exatamente 14 caracteres."),
  photoPath: z.string().trim().max(500).nullable().optional(),
  termsAccepted: z.boolean(),
});

export const getMyPassengerProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("mototaxi_passengers")
      .select("id,user_id,full_name,phone,bi_number,photo_path,bi_status,terms_accepted_at,created_at,updated_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  });

export const saveMyPassengerProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => passengerProfileInput.parse(data))
  .handler(async ({ data, context }) => {
    if (!data.termsAccepted) throw new Error("Aceita as regras do serviço para continuar.");
    const existing = await context.supabase
      .from("mototaxi_passengers")
      .select("photo_path")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (existing.error) throw new Error(existing.error.message);

    const values = {
      user_id: context.userId,
      full_name: data.fullName,
      phone: data.phone,
      bi_number: data.biNumber,
      photo_path: data.photoPath ?? existing.data?.photo_path ?? null,
      terms_accepted_at: new Date().toISOString(),
    };
    const { data: profile, error } = await context.supabase
      .from("mototaxi_passengers")
      .upsert(values, { onConflict: "user_id" })
      .select("id,user_id,full_name,phone,bi_number,photo_path,bi_status,terms_accepted_at")
      .single();
    if (error || !profile) throw new Error(error?.message ?? "Não foi possível guardar o cadastro.");
    return profile;
  });

export const getMyMototaxiPhotoUrl = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ path: z.string().min(1) }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: profile } = await context.supabase
      .from("mototaxi_passengers")
      .select("photo_path")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!profile?.photo_path || profile.photo_path !== data.path) throw new Error("Fotografia não encontrada.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: signed, error } = await supabaseAdmin.storage
      .from("mototaxi-profile-photos")
      .createSignedUrl(data.path, 600);
    if (error || !signed?.signedUrl) throw new Error("Não foi possível abrir a fotografia.");
    return { url: signed.signedUrl };
  });

const rideRequestInput = z.object({
  driverId: z.string().uuid(),
  passengerName: z.string().trim().min(2, "Indica o teu nome").max(120),
  passengerPhone: z.string().trim().min(6, "Indica um telefone válido").max(40),
  pickupLat: geoLat,
  pickupLng: geoLng,
  pickupDescription: z.string().trim().max(240).default(""),
  destinationDescription: z.string().trim().max(240).default(""),
});

export const createRideRequest = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => rideRequestInput.parse(data))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const { data: passenger, error: passengerError } = await context.supabase
      .from("mototaxi_passengers")
      .select("id,full_name,phone,bi_status")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (passengerError) throw new Error(passengerError.message);
    if (!passenger) throw new Error("Cria primeiro o teu cadastro de passageiro.");
    if (passenger.bi_status !== "verificado") throw new Error("O teu BI ainda não foi verificado pelo administrador.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: driver, error } = await supabaseAdmin
      .from("mototaxi_drivers")
      .select("id, approval_status, is_available")
      .eq("id", data.driverId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!driver) throw new Error("Motoqueiro não encontrado.");
    if (driver.approval_status !== "aprovado" || !driver.is_available) {
      throw new Error("Este motoqueiro já não está disponível. Escolhe outro, por favor.");
    }

    const token = crypto.randomUUID();
    const { data: request, error: insertError } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .insert({
        passenger_token: token,
        driver_id: data.driverId,
        passenger_name: passenger.full_name,
        passenger_phone: passenger.phone,
        pickup_lat: data.pickupLat,
        pickup_lng: data.pickupLng,
        pickup_description: data.pickupDescription,
        destination_description: data.destinationDescription,
        status: "pendente",
      })
      .select("id, expires_at")
      .single();
    if (insertError || !request) throw new Error("Não foi possível enviar o pedido. Tenta novamente.");
    return {
      requestId: request.id as string,
      token,
      expiresAt: request.expires_at as string,
    };
  });

export const getRideStatus = createServerFn({ method: "GET" })
  .inputValidator((data: unknown) =>
    z.object({ requestId: z.string().uuid(), token: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: req, error } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .select("id, status, expires_at, driver_id, passenger_token")
      .eq("id", data.requestId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    // O token funciona como chave de acesso do passageiro (que não tem conta).
    if (!req || req.passenger_token !== data.token) throw new Error("Pedido não encontrado.");

    let status = req.status;
    if (status === "pendente" && new Date(req.expires_at as string).getTime() <= Date.now()) {
      await supabaseAdmin
        .from("mototaxi_ride_requests")
        .update({ status: "expirado" })
        .eq("id", req.id)
        .eq("status", "pendente");
      status = "expirado";
    }

    let driver: {
      fullName: string;
      phone: string;
      photoUrl: string | null;
      vehicle: { make: string; model: string; color: string; plate: string };
      rating: number;
      tripsCount: number;
    } | null = null;

    if (status === "aceite") {
      const { data: d } = await supabaseAdmin
        .from("mototaxi_drivers")
        .select(
          "full_name, phone, photo_path, vehicle_make, vehicle_model, vehicle_color, vehicle_plate, rating, trips_count",
        )
        .eq("id", req.driver_id)
        .maybeSingle();
      if (d) {
        const baseUrl = String(process.env["SUPABASE_URL"] ?? "").replace(/\/$/, "");
        const photoUrl = d.photo_path
          ? `${baseUrl}/storage/v1/object/public/mototaxi-public-photos/${d.photo_path.split("/").map(encodeURIComponent).join("/")}`
          : null;
        driver = {
          fullName: d.full_name || "Motoqueiro",
          phone: d.phone || "",
          photoUrl,
          vehicle: {
            make: d.vehicle_make ?? "",
            model: d.vehicle_model ?? "",
            color: d.vehicle_color ?? "",
            plate: d.vehicle_plate ?? "",
          },
          rating: Number(d.rating ?? 0),
          tripsCount: d.trips_count ?? 0,
        };
      }
    }

    return { status, driver, expiresAt: req.expires_at as string | null };
  });

export const cancelRideRequest = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ requestId: z.string().uuid(), token: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: req } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .select("id, status, passenger_token")
      .eq("id", data.requestId)
      .maybeSingle();
    if (!req || req.passenger_token !== data.token) throw new Error("Pedido não encontrado.");
    if (req.status !== "pendente") throw new Error("Este pedido já não está à espera de resposta.");
    await supabaseAdmin
      .from("mototaxi_ride_requests")
      .update({ status: "cancelado", responded_at: new Date().toISOString() })
      .eq("id", req.id)
      .eq("status", "pendente");
    return { ok: true };
  });

// ============ Motoqueiro (conta autenticada) ============

const driverProfileInput = z.object({
  fullName: z.string().trim().min(2, "Indica o teu nome completo").max(120),
  phone: z.string().trim().min(6, "Indica um telefone válido").max(40),
  municipality: z.string().trim().min(2).max(80).default("Cuito"),
  vehicleMake: z.string().trim().max(60).default(""),
  vehicleModel: z.string().trim().max(60).default(""),
  vehicleColor: z.string().trim().max(60).default(""),
  vehiclePlate: z.string().trim().max(20).default(""),
  biNumber: z.string().trim().transform(normalizeBi).refine((value) => /^[A-Z0-9]{14}$/.test(value), "O número do BI deve conter exatamente 14 caracteres."),
  photoPath: z.string().trim().max(500).nullable().optional(),
  vehiclePhotoPath: z.string().trim().max(500).nullable().optional(),
});

export const getMyDriverProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("mototaxi_drivers")
      .select("*")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  });

export const saveMyDriverProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => driverProfileInput.parse(data))
  .handler(async ({ data, context }) => {
    const { data: existing, error: readError } = await context.supabase
      .from("mototaxi_drivers")
      .select("id, approval_status, photo_path, vehicle_photo_path")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);

    const values = {
      full_name: data.fullName,
      phone: data.phone,
      municipality: data.municipality,
      vehicle_make: data.vehicleMake,
      vehicle_model: data.vehicleModel,
      vehicle_color: data.vehicleColor,
      vehicle_plate: data.vehiclePlate,
      bi_number: data.biNumber,
      photo_path: data.photoPath ?? existing?.photo_path ?? null,
      vehicle_photo_path: data.vehiclePhotoPath ?? existing?.vehicle_photo_path ?? null,
    };

    if (existing) {
      const { error } = await context.supabase
        .from("mototaxi_drivers")
        .update(values)
        .eq("id", existing.id);
      if (error) throw new Error(error.message);
      return { created: false, approvalStatus: existing.approval_status as string };
    }

    const { data: created, error } = await context.supabase
      .from("mototaxi_drivers")
      .insert({ user_id: context.userId, ...values })
      .select("id, approval_status")
      .single();
    if (error || !created) throw new Error(error?.message ?? "Não foi possível criar o perfil.");
    return { created: true, approvalStatus: created.approval_status as string };
  });

export const reviewMototaxiDriver = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({
      driverId: z.string().uuid(),
      action: z.enum(["aprovar", "rejeitar", "suspender", "verificar_documentos", "teste_apto", "teste_nao_apto"]),
      testDriveStatus: z.enum(["pendente", "apto", "nao_apto"]).optional(),
      documentsStatus: z.enum(["pendente", "verificado", "rejeitado"]).optional(),
      biStatus: z.enum(["pendente", "verificado", "rejeitado"]).optional(),
      notes: z.string().trim().max(1000).optional(),
    }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { data: role, error: roleError } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (roleError) throw new Error(roleError.message);
    if (!role) throw new Error("Acesso de administrador necessário.");

    const { data: current, error: currentError } = await context.supabase
      .from("mototaxi_drivers")
      .select("approval_status, bi_status, documents_status, test_drive_status")
      .eq("id", data.driverId)
      .maybeSingle();
    if (currentError) throw new Error(currentError.message);
    if (!current) throw new Error("Pedido de motoqueiro não encontrado.");

    if (data.action === "aprovar" && (current.bi_status !== "verificado" || current.documents_status !== "verificado" || current.test_drive_status !== "apto")) {
      throw new Error("Antes de aprovar, verifica o BI, os documentos e regista o teste de condução como apto.");
    }

    const nextStatus = data.action === "aprovar" ? "aprovado" : data.action === "rejeitar" ? "rejeitado" : data.action === "suspender" ? "suspenso" : current.approval_status;
    const updates: TablesUpdate<"mototaxi_drivers"> = {};
    if (["aprovar", "rejeitar", "suspender"].includes(data.action)) {
      updates["approval_status"] = nextStatus;
      updates["is_available"] = false;
    }
    if (data.action === "verificar_documentos") {
      updates["documents_status"] = "verificado";
      updates["bi_status"] = "verificado";
      updates["approval_status"] = current.approval_status === "pendente" ? "em_analise" : current.approval_status;
    }
    if (data.action === "teste_apto") {
      updates["test_drive_status"] = "apto";
      updates["approval_status"] = current.approval_status === "pendente" ? "em_analise" : current.approval_status;
    }
    if (data.action === "teste_nao_apto") {
      updates["test_drive_status"] = "nao_apto";
      updates["approval_status"] = "em_analise";
      updates["is_available"] = false;
    }
    if (data.testDriveStatus) updates["test_drive_status"] = data.testDriveStatus;
    if (data.documentsStatus) updates["documents_status"] = data.documentsStatus;
    if (data.biStatus) updates["bi_status"] = data.biStatus;
    if (data.notes !== undefined) updates["test_drive_notes"] = data.notes;

    const { error } = await context.supabase
      .from("mototaxi_drivers")
      .update(updates)
      .eq("id", data.driverId);
    if (error) throw new Error(error.message);
    return { ok: true, approvalStatus: nextStatus };
  });

export const reviewMototaxiPassenger = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({
      passengerId: z.string().uuid(),
      action: z.enum(["verificar_bi", "rejeitar_bi"]),
    }).parse(data),
  )
  .handler(async ({ data, context }) => {
    await requireAdminRole(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const status = data.action === "verificar_bi" ? "verificado" : "rejeitado";
    const { error } = await supabaseAdmin
      .from("mototaxi_passengers")
      .update({ bi_status: status })
      .eq("id", data.passengerId);
    if (error) throw new Error(error.message);
    return { ok: true, biStatus: status };
  });

export const setDriverAvailability = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ available: z.boolean() }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: driver, error: readError } = await context.supabase
      .from("mototaxi_drivers")
      .select("id, approval_status")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!driver) throw new Error("Perfil de motoqueiro não encontrado.");
    if (driver.approval_status !== "aprovado") {
      throw new Error("Ainda não estás aprovado para receber pedidos de viagem.");
    }
    const { error } = await context.supabase
      .from("mototaxi_drivers")
      .update({ is_available: data.available })
      .eq("id", driver.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const updateDriverLocation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ lat: geoLat, lng: geoLng }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: driver, error: readError } = await context.supabase
      .from("mototaxi_drivers")
      .select("id, approval_status, is_available")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!driver) throw new Error("Perfil de motoqueiro não encontrado.");
    if (driver.approval_status !== "aprovado") throw new Error("Ainda não estás aprovado.");
    if (!driver.is_available) throw new Error("Fica disponível antes de atualizar a localização.");
    const { error } = await context.supabase
      .from("mototaxi_drivers")
      .update({
        lat: data.lat,
        lng: data.lng,
        location_updated_at: new Date().toISOString(),
      })
      .eq("id", driver.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listDriverRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: driver, error: driverError } = await context.supabase
      .from("mototaxi_drivers")
      .select("id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (driverError) throw new Error(driverError.message);
    if (!driver) return { requests: [] };
    const { data, error } = await context.supabase
      .from("mototaxi_ride_requests")
      .select(
        "id, passenger_name, passenger_phone, pickup_lat, pickup_lng, pickup_description, destination_description, created_at, expires_at",
      )
      .eq("driver_id", driver.id)
      .eq("status", "pendente")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return { requests: data ?? [] };
  });

export const respondToRideRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ requestId: z.string().uuid(), accept: z.boolean() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: driver, error: driverError } = await context.supabase
      .from("mototaxi_drivers")
      .select("id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (driverError) throw new Error(driverError.message);
    if (!driver) throw new Error("Perfil de motoqueiro não encontrado.");

    const { data: req, error } = await context.supabase
      .from("mototaxi_ride_requests")
      .select("id, status")
      .eq("id", data.requestId)
      .eq("driver_id", driver.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!req) throw new Error("Pedido não encontrado.");
    if (req.status !== "pendente") throw new Error("Este pedido já foi respondido.");

    const now = new Date().toISOString();
    const { error: updateError } = await context.supabase
      .from("mototaxi_ride_requests")
      .update({
        status: data.accept ? "aceite" : "recusado",
        responded_at: now,
        accepted_at: data.accept ? now : null,
      })
      .eq("id", req.id)
      .eq("status", "pendente");
    if (updateError) throw new Error("Não foi possível responder ao pedido. Tenta novamente.");

    if (data.accept) {
      // trips_count é protegido por trigger: só o servidor (service_role) incrementa.
      const { data: current } = await supabaseAdmin
        .from("mototaxi_drivers")
        .select("trips_count")
        .eq("id", driver.id)
        .maybeSingle();
      await supabaseAdmin
        .from("mototaxi_drivers")
        .update({ trips_count: (current?.trips_count ?? 0) + 1 })
        .eq("id", driver.id);
    }
    return { ok: true };
  });

// ============ Administração (aproveitar/rejeitar motoqueiros) ============

async function requireAdminRole(context: { supabase: any; userId: string }) {
  const { data: isAdmin } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (!isAdmin) throw new Error("Apenas o administrador pode fazer isto.");
}

export const adminListMototaxiDrivers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdminRole(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("mototaxi_drivers")
      .select(
        "id, user_id, full_name, phone, vehicle_make, vehicle_model, vehicle_color, vehicle_plate, municipality, rating, trips_count, approval_status, is_available, created_at",
      )
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return { drivers: data ?? [] };
  });

export const adminSetMototaxiDriverStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        driverId: z.string().uuid(),
        status: z.enum(["pendente", "em_analise", "aprovado", "rejeitado", "suspenso"]),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    await requireAdminRole(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("mototaxi_drivers")
      .update({ approval_status: data.status })
      .eq("id", data.driverId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
