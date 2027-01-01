// Módulo Mototáxi (Bazar do Bié) — funções de servidor isoladas.
// As tabelas mototaxi_* são encaminhadas exclusivamente para o esquema Supabase transport.
// Não reutiliza tabelas de produtos/serviços; usa mototaxi_drivers e mototaxi_ride_requests.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { TablesUpdate } from "@/integrations/supabase/types";

async function transportContextClient(fallback: any) {
  const { withTransportTables } = await import("@/integrations/supabase/transport.server");
  return withTransportTables(fallback);
}

const geoLat = z.number().min(-90).max(90);
const geoLng = z.number().min(-180).max(180);

const MAX_DISTANCE_KM = 15;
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
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const { data: rows, error } = await supabaseAdmin
      .from("mototaxi_drivers")
      .select("id, full_name, phone, photo_path, vehicle_photo_path, vehicle_make, vehicle_model, vehicle_color, vehicle_plate, vehicle_type, province, municipality, rating, trips_count, lat, lng, location_updated_at, approval_status, is_available, accepted_payment_methods")
      .eq("approval_status", "aprovado")
      .eq("is_available", true)
      .not("lat", "is", null)
      .not("lng", "is", null);
    if (error) throw new Error(error.message);

    const baseUrl = String(process.env["SUPABASE_URL"] ?? "").replace(/\/$/, "");
    const publicPhoto = (path: string | null | undefined) =>
      path ? `${baseUrl}/storage/v1/object/public/mototaxi-public-photos/${path.split("/").map(encodeURIComponent).join("/")}` : null;

    const drivers = (rows ?? [])
      .map((d) => ({
        id: d.id,
        fullName: d.full_name || "Motorista",
        phone: d.phone || "",
        vehicleType: d.vehicle_type === "carro" ? "carro" as const : "moto" as const,
        photoUrl: publicPhoto(d.photo_path),
        vehiclePhotoUrl: publicPhoto(d.vehicle_photo_path),
        rating: Number(d.rating ?? 0),
        tripsCount: d.trips_count ?? 0,
        acceptedPaymentMethods: Array.isArray(d.accepted_payment_methods) && d.accepted_payment_methods.length ? d.accepted_payment_methods : ["Dinheiro"],
        vehicle: { make: d.vehicle_make ?? "", model: d.vehicle_model ?? "", color: d.vehicle_color ?? "", plate: d.vehicle_plate ?? "" },
        province: d.province ?? "",
        municipality: d.municipality,
        lat: d.lat as number,
        location_updated_at: d.location_updated_at,
        lng: d.lng as number,
        distanceKm: Math.round(haversineKm(data.lat, data.lng, d.lat as number, d.lng as number) * 10) / 10,
      }))
      .filter((d) => d.distanceKm <= MAX_DISTANCE_KM && !!d.location_updated_at && new Date(d.location_updated_at).getTime() >= Date.now() - LOCATION_FRESH_MINUTES * 60_000)
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 20);

    return {
      drivers,
      serviceArea: {
        municipality: "Angola",
        municipalities: ["Todos os municípios"],
        radiusKm: MAX_DISTANCE_KM,
        inside: true,
        distanceFromCenterKm: 0,
      },
    };
  });

const normalizeBi = (value: string) => value.trim().replace(/[^A-Za-z0-9]/g, "").toUpperCase();

const passengerProfileInput = z.object({
  province: z.string().trim().min(2).max(80),
  municipality: z.string().trim().min(2).max(80),
  fullName: z.string().trim().min(3, "Indica o nome completo.").max(120),
  phone: z.string().trim().min(6, "Indica um telefone válido.").max(40),
  biNumber: z.string().trim().transform(normalizeBi).refine((value) => /^[A-Z0-9]{14}$/.test(value), "O número do BI deve conter exatamente 14 caracteres."),
  photoPath: z.string().trim().max(500).nullable().optional(),
  termsAccepted: z.boolean(),
});

export const getMyPassengerProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const full = await ((await transportContextClient(context.supabase as any)) as any)
      .from("mototaxi_passengers")
      .select("id,user_id,full_name,phone,bi_number,photo_path,province,municipality,bi_status,terms_accepted_at,created_at,updated_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!full.error) return full.data;
    const schemaMismatch = full.error.code === "42703" || full.error.code === "PGRST204" || /column .* does not exist|schema cache/i.test(full.error.message);
    if (!schemaMismatch) throw new Error(full.error.message);
    const legacy = await ((await transportContextClient(context.supabase as any)) as any)
      .from("mototaxi_passengers")
      .select("id,user_id,full_name,phone,bi_number,photo_path,bi_status,terms_accepted_at,created_at,updated_at")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (legacy.error) throw new Error(legacy.error.message);
    return legacy.data ? { ...legacy.data, province: null, municipality: null } : null;
  });

export const saveMyPassengerProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => passengerProfileInput.parse(data))
  .handler(async ({ data, context }) => {
    if (!data.termsAccepted) throw new Error("Aceita as regras do serviço para continuar.");
    const { data: passengerMunicipality, error: municipalityError } = await (await transportContextClient(context.supabase as any)).from("municipalities").select("id").eq("country", "Angola").eq("active", true).eq("province", data.province).eq("name", data.municipality).maybeSingle();
    const municipalityCatalogUnavailable = !!municipalityError && (municipalityError.code === "42P01" || municipalityError.code === "PGRST205" || /does not exist|schema cache|could not find the table/i.test(municipalityError.message));
    if (municipalityError && !municipalityCatalogUnavailable) throw new Error(municipalityError.message);
    if (!municipalityCatalogUnavailable && !passengerMunicipality) throw new Error("Seleciona uma província e um município válidos.");
    const existing = await (await transportContextClient(context.supabase as any))
      .from("mototaxi_passengers")
      .select("photo_path")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (existing.error) throw new Error(existing.error.message);

    const values = {
      user_id: context.userId,
      full_name: data.fullName,
      phone: data.phone,
      province: data.province,
      municipality: data.municipality,
      bi_number: data.biNumber,
      photo_path: data.photoPath ?? existing.data?.photo_path ?? null,
      terms_accepted_at: new Date().toISOString(),
    };
    const full = await ((await transportContextClient(context.supabase as any)) as any)
      .from("mototaxi_passengers")
      .upsert(values, { onConflict: "user_id" })
      .select("id,user_id,full_name,phone,bi_number,photo_path,province,municipality,bi_status,terms_accepted_at")
      .single();
    if (!full.error && full.data) return full.data;
    const schemaMismatch = !!full.error && (full.error.code === "42703" || full.error.code === "PGRST204" || /column .* does not exist|schema cache/i.test(full.error.message));
    if (!schemaMismatch) throw new Error(full.error?.message ?? "Não foi possível guardar o cadastro.");
    const { province: _province, municipality: _municipality, ...legacyValues } = values;
    const legacy = await ((await transportContextClient(context.supabase as any)) as any)
      .from("mototaxi_passengers")
      .upsert(legacyValues, { onConflict: "user_id" })
      .select("id,user_id,full_name,phone,bi_number,photo_path,bi_status,terms_accepted_at")
      .single();
    if (legacy.error || !legacy.data) throw new Error(legacy.error?.message ?? "Não foi possível guardar o cadastro.");
    return { ...legacy.data, province: data.province, municipality: data.municipality };
  });

export const getMyMototaxiPhotoUrl = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ path: z.string().min(1) }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: profile } = await (await transportContextClient(context.supabase as any))
      .from("mototaxi_passengers")
      .select("photo_path")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (!profile?.photo_path || profile.photo_path !== data.path) throw new Error("Fotografia não encontrada.");
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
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
  destinationLat: geoLat.optional(),
  destinationLng: geoLng.optional(),
  paymentMethod: z.enum(["Dinheiro", "Multicaixa Express", "Transferência bancária", "TPA"]).default("Dinheiro"),
  approximateDistanceKm: z.number().positive().max(100).optional(),
  priceMode: z.enum(["automatic", "driver_proposal"]).default("automatic"),
});


// Geocodificação e estimativa de percurso para o destino. Usa distância rodoviária
// quando o serviço de rotas responde; caso contrário, apresenta uma estimativa conservadora.
async function routeDistanceMeters(fromLat: number, fromLng: number, toLat: number, toLng: number) {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=false`;
    const response = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (response.ok) {
      const data = await response.json() as { routes?: Array<{ distance?: number }> };
      const meters = data.routes?.[0]?.distance;
      if (typeof meters === "number" && meters > 0) return { meters: Math.round(meters), source: "percurso rodoviário" as const };
    }
  } catch { /* usa estimativa se o serviço de rotas não responder */ }
  return { meters: Math.max(100, Math.round(haversineKm(fromLat, fromLng, toLat, toLng) * 1000 * 1.35)), source: "estimativa aproximada" as const };
}

type NominatimPlace = { lat: string; lon: string; display_name?: string; type?: string; class?: string };

async function searchNominatim(query: string, municipality: string, limit: number): Promise<NominatimPlace[]> {
  const scopedQuery = `${query}, ${municipality}, Angola`;
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=${limit}&countrycodes=ao&q=${encodeURIComponent(scopedQuery)}`;
  const response = await fetch(url, {
    headers: { "Accept": "application/json", "User-Agent": "BazarDoBieMototaxi/1.1 (Angola)" },
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw new Error("Não foi possível consultar o mapa. Tenta novamente ou indica outro ponto de referência.");
  return await response.json() as NominatimPlace[];
}

async function geocodeDestination(destination: string, municipality = "Angola", coordinates?: { lat: number; lng: number; label?: string | undefined }) {
  if (coordinates && Number.isFinite(coordinates.lat) && Number.isFinite(coordinates.lng) && (coordinates.lat !== 0 || coordinates.lng !== 0)) {
    return { lat: coordinates.lat, lng: coordinates.lng, label: coordinates.label ?? destination };
  }
  const queries = [`${destination}, ${municipality}`, destination];
  for (const query of queries) {
    try {
      const places = await searchNominatim(query, municipality, 1);
      if (places.length) return { lat: Number(places[0]!.lat), lng: Number(places[0]!.lon), label: places[0]!.display_name ?? destination };
    } catch { /* tenta a consulta seguinte antes de devolver erro */ }
  }
  throw new Error(`Não encontrei “${destination}” no mapa de Angola. Escolhe uma sugestão ou indica um ponto de referência próximo.`);
}

export const searchMototaxiPlaces = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    query: z.string().trim().min(2).max(120),
    municipality: z.string().trim().min(2).max(100).default("Angola"),
  }).parse(data))
  .handler(async ({ data }) => {
    // Pesquisa provincial, sem prender o passageiro ao município onde está.
    // A pesquisa de destinos é nacional e não fica presa à província de origem.
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&countrycodes=ao&q=${encodeURIComponent(data.query + ", Angola")}`;
    const response = await fetch(url, {
      headers: { "Accept": "application/json", "User-Agent": "BazarDoBieMototaxi/1.2 (Angola)" },
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) throw new Error("Não foi possível consultar o mapa.");
    const places = await response.json() as NominatimPlace[];
    return {
      places: places.map((place) => ({
        label: place.display_name ?? data.query,
        lat: Number(place.lat),
        lng: Number(place.lon),
        category: place.type ?? place.class ?? "Local no mapa",
      })).filter((place) => Number.isFinite(place.lat) && Number.isFinite(place.lng)),
    };
  });

function fareForDistance(meters: number, vehicleType: "moto" | "carro" = "moto") {
  // Tarifa-base: 100 Kz por cada 200 metros iniciados; carro custa 4×.
  const motorcycleFare = Math.max(100, Math.ceil(meters / 200) * 100);
  return vehicleType === "carro" ? motorcycleFare * 4 : motorcycleFare;
}

export const quoteMototaxiRide = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    pickupLat: geoLat, pickupLng: geoLng,
    destinationDescription: z.string().trim().min(2, "Indica o bairro ou destino.").max(240),
    municipality: z.string().trim().min(2).max(100).default("Angola"),
    vehicleType: z.enum(["moto", "carro"]).default("moto"),
    destinationLat: geoLat.optional(),
    destinationLng: geoLng.optional(),
    resolvedDestination: z.string().trim().max(240).optional(),
  }).parse(data))
  .handler(async ({ data }) => {
    let destination: { lat: number; lng: number; label: string };
    try {
      destination = await geocodeDestination(
        data.destinationDescription,
        data.municipality,
        typeof data.destinationLat === "number" && typeof data.destinationLng === "number"
          ? { lat: data.destinationLat, lng: data.destinationLng, label: data.resolvedDestination }
          : undefined,
      );
    } catch (error) {
      if (error instanceof Error && /Não encontrei/i.test(error.message)) {
        return {
          foundOnMap: false,
          priceMode: "driver_proposal" as const,
          vehicleType: data.vehicleType,
          destinationLat: null,
          destinationLng: null,
          resolvedDestination: data.destinationDescription,
          distanceMeters: null,
          distanceKm: null,
          fareKz: null,
          distanceSource: "destino não localizado no mapa",
          rateText: "O motorista propõe o preço para este local",
        };
      }
      throw error;
    }
    const route = await routeDistanceMeters(data.pickupLat, data.pickupLng, destination.lat, destination.lng);
    return {
      foundOnMap: true,
      priceMode: "automatic" as const,
      vehicleType: data.vehicleType,
      destinationLat: destination.lat,
      destinationLng: destination.lng,
      resolvedDestination: destination.label,
      distanceMeters: route.meters,
      distanceKm: Math.round(route.meters / 100) / 10,
      fareKz: fareForDistance(route.meters, data.vehicleType),
      distanceSource: route.source,
      rateText: data.vehicleType === "carro"
        ? "Tarifa do carro: 4× a tarifa da moto (100 Kz por cada 200 metros iniciados)"
        : "100 Kz por cada 200 metros iniciados",
    };
  });

export const createRideRequest = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => rideRequestInput.parse(data))
  .middleware([requireSupabaseAuth])
  .handler(async ({ data, context }) => {
    const { data: passenger, error: passengerError } = await (await transportContextClient(context.supabase as any))
      .from("mototaxi_passengers")
      .select("id,full_name,phone,bi_status")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (passengerError) throw new Error(passengerError.message);
    if (!passenger) throw new Error("Cria primeiro o teu cadastro de passageiro.");
    if (passenger.bi_status !== "verificado") throw new Error("O teu BI ainda não foi verificado pelo administrador.");
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const { data: driver, error } = await supabaseAdmin
      .from("mototaxi_drivers")
      .select("id, user_id, approval_status, is_available, vehicle_type, province, municipality")
      .eq("id", data.driverId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!driver) throw new Error("Motoqueiro não encontrado.");
    if (driver.approval_status !== "aprovado" || !driver.is_available) {
      throw new Error("Este motoqueiro já não está disponível. Escolhe outro, por favor.");
    }
    const { data: paymentDriver } = await supabaseAdmin.from("mototaxi_drivers").select("accepted_payment_methods").eq("id", data.driverId).maybeSingle();
    const acceptedMethods = paymentDriver?.accepted_payment_methods?.length ? paymentDriver.accepted_payment_methods : ["Dinheiro"];
    if (!acceptedMethods.includes(data.paymentMethod)) throw new Error("Este motoqueiro não aceita essa forma de pagamento. Escolhe uma das opções disponíveis.");

    if (!data.destinationDescription.trim()) throw new Error("Indica o bairro ou destino.");
    const vehicleType = driver.vehicle_type === "carro" ? "carro" : "moto";
    let resolvedDestinationLat: number | null = typeof data.destinationLat === "number" ? data.destinationLat : null;
    let resolvedDestinationLng: number | null = typeof data.destinationLng === "number" ? data.destinationLng : null;
    let effectiveMeters: number | null = null;
    let fareKz: number | null = null;
    const needsDriverProposal = data.priceMode === "driver_proposal";

    if (needsDriverProposal) {
      if (resolvedDestinationLat !== null || resolvedDestinationLng !== null || data.approximateDistanceKm) {
        throw new Error("A proposta do motorista só pode ser usada quando o destino não foi localizado no mapa.");
      }
      try {
        await geocodeDestination(data.destinationDescription, driver.municipality || "Angola");
        throw new Error("O destino foi encontrado no mapa. Volta a calcular o preço automático.");
      } catch (error) {
        if (!(error instanceof Error) || !/Não encontrei/i.test(error.message)) throw error;
      }
    } else {
      let destination = resolvedDestinationLat !== null && resolvedDestinationLng !== null
        ? { lat: resolvedDestinationLat, lng: resolvedDestinationLng, label: data.destinationDescription }
        : null;
      if (!destination && !data.approximateDistanceKm) {
        destination = await geocodeDestination(data.destinationDescription, driver.municipality || "Angola");
        resolvedDestinationLat = destination.lat;
        resolvedDestinationLng = destination.lng;
      }
      const route = destination
        ? await routeDistanceMeters(data.pickupLat, data.pickupLng, destination.lat, destination.lng)
        : { meters: Math.round((data.approximateDistanceKm ?? 1) * 1000), source: "distância aproximada" as const };
      effectiveMeters = data.approximateDistanceKm ? Math.round(data.approximateDistanceKm * 1000) : route.meters;
      fareKz = fareForDistance(effectiveMeters, vehicleType);
    }
    const initialStatus = needsDriverProposal ? "aguarda_proposta" : "pendente";
    const token = crypto.randomUUID();
    const now = new Date().toISOString();
    const { data: request, error: insertError } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .insert({
        passenger_token: token,
        driver_id: data.driverId,
        passenger_name: passenger.full_name,
        passenger_phone: passenger.phone,
        pickup_lat: data.pickupLat,
        pickup_lng: data.pickupLng,
        destination_description: data.destinationDescription,
        destination_lat: resolvedDestinationLat,
        destination_lng: resolvedDestinationLng,
        pickup_description: data.approximateDistanceKm ? `${data.pickupDescription} (localização/distância aproximada)` : data.pickupDescription,
        estimated_distance_m: effectiveMeters,
        fare_estimate_kz: fareKz,
        driver_proposed_fare_kz: null,
        vehicle_type: vehicleType,
        price_mode: needsDriverProposal ? "driver_proposal" : "automatic",
        passenger_user_id: context.userId,
        payment_method: data.paymentMethod,
        commission_rate_pct: 4.5,
        commission_amount_kz: fareKz === null ? 0 : Math.round(fareKz * 0.045),
        trip_events: [{ status: initialStatus, at: now, label: needsDriverProposal ? "Pedido enviado: o motorista deve propor o preço" : "Pedido criado" }],
        status: initialStatus,
      })
      .select("id, expires_at, estimated_distance_m, fare_estimate_kz, status")
      .single();
    if (insertError || !request) throw new Error("Não foi possível enviar o pedido. Tenta novamente.");
    try {
      const { pushEvents } = await import("@/lib/push.server");
      await pushEvents.rideRequestToDriver(
        driver.user_id ?? null,
        passenger.full_name,
        data.destinationDescription,
        request.id as string,
      );
    } catch (pushError) {
      // A falha de notificações nunca invalida um pedido de viagem já criado.
      console.error("[push] não foi possível notificar o motoqueiro:", pushError);
    }
    return {
      requestId: request.id as string,
      token,
      expiresAt: request.expires_at as string,
      distanceMeters: request.estimated_distance_m as number,
      fareKz: request.fare_estimate_kz as number | null,
      status: request.status as string,
    };
  });

export const getRideStatus = createServerFn({ method: "GET" })
  .inputValidator((data: unknown) =>
    z.object({ requestId: z.string().uuid(), token: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const { data: req, error } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .select("id, status, expires_at, driver_id, passenger_token, passenger_user_id, destination_description, destination_lat, destination_lng, estimated_distance_m, fare_estimate_kz, driver_proposed_fare_kz, vehicle_type, price_mode, trip_events, arrived_at, started_at, completed_at, pickup_lat, pickup_lng, pickup_description")
      .eq("id", data.requestId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    // O token funciona como chave de acesso do passageiro (que não tem conta).
    if (!req || req.passenger_token !== data.token) throw new Error("Pedido não encontrado.");
    const { data: review } = await supabaseAdmin
      .from("mototaxi_ride_reviews")
      .select("rating, comment, created_at")
      .eq("ride_request_id", req.id)
      .maybeSingle();

    // A localização é filtrada pela viagem e só é exposta a quem possui
    // o token privado dessa encomenda/viagem.
    const { data: locationRows, error: locationError } = await supabaseAdmin
      .from("mototaxi_driver_locations")
      .select("latitude, longitude, accuracy_m, heading_deg, speed_mps, recorded_at")
      .eq("ride_request_id", req.id)
      .order("recorded_at", { ascending: false })
      .limit(1);
    if (locationError) throw new Error(locationError.message);
    const latestLocation = locationRows?.[0] ?? null;
    const liveLocation = latestLocation && Date.now() - new Date(latestLocation.recorded_at).getTime() <= 120_000
      ? {
          lat: Number(latestLocation.latitude),
          lng: Number(latestLocation.longitude),
          accuracyM: latestLocation.accuracy_m == null ? null : Number(latestLocation.accuracy_m),
          headingDeg: latestLocation.heading_deg == null ? null : Number(latestLocation.heading_deg),
          speedMps: latestLocation.speed_mps == null ? null : Number(latestLocation.speed_mps),
          recordedAt: latestLocation.recorded_at,
        }
      : null;

    let status = req.status;
    if (["pendente", "aguarda_proposta", "proposta_enviada"].includes(status) && new Date(req.expires_at as string).getTime() <= Date.now()) {
      const now = new Date().toISOString();
      const events = Array.isArray(req.trip_events)
        ? req.trip_events as Array<{ status: string; at: string; label?: string }>
        : [];
      const { data: expired, error: expireError } = await supabaseAdmin
        .from("mototaxi_ride_requests")
        .update({
          status: "expirado",
          responded_at: now,
          trip_events: [...events, { status: "expirado", at: now, label: "Pedido expirou sem resposta do motoqueiro" }],
        })
        .eq("id", req.id)
        .eq("passenger_token", data.token)
        .in("status", ["pendente", "aguarda_proposta", "proposta_enviada"])
        .select("id")
        .maybeSingle();
      if (expireError) throw new Error(expireError.message);
      if (expired) {
        status = "expirado";
      } else {
        const { data: latest, error: latestError } = await supabaseAdmin
          .from("mototaxi_ride_requests")
          .select("status")
          .eq("id", req.id)
          .eq("passenger_token", data.token)
          .maybeSingle();
        if (latestError) throw new Error(latestError.message);
        status = latest?.status ?? status;
      }
    }

    let driver: {
      fullName: string;
      phone: string;
      photoUrl: string | null;
      vehicleType: "moto" | "carro";
      vehicle: { make: string; model: string; color: string; plate: string };
      rating: number;
      tripsCount: number;
    } | null = null;

    if (["proposta_enviada", "aceite", "a_caminho", "chegou_passageiro", "em_viagem", "concluida"].includes(status)) {
      const { data: d } = await supabaseAdmin
        .from("mototaxi_drivers")
        .select(
          "full_name, phone, photo_path, vehicle_make, vehicle_model, vehicle_color, vehicle_plate, vehicle_type, rating, trips_count",
        )
        .eq("id", req.driver_id)
        .maybeSingle();
      if (d) {
        const baseUrl = String(process.env["SUPABASE_URL"] ?? "").replace(/\/$/, "");
        const photoUrl = d.photo_path
          ? `${baseUrl}/storage/v1/object/public/mototaxi-public-photos/${d.photo_path.split("/").map(encodeURIComponent).join("/")}`
          : null;
        driver = {
          fullName: d.full_name || "Motorista",
          phone: d.phone || "",
          photoUrl,
          vehicleType: d.vehicle_type === "carro" ? "carro" as const : "moto" as const,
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

    return {
      status, driver, liveLocation, expiresAt: req.expires_at as string | null,
      destination: req.destination_description as string,
      destinationLat: req.destination_lat as number | null,
      destinationLng: req.destination_lng as number | null,
      pickup: req.pickup_description as string,
      pickupLat: req.pickup_lat as number,
      pickupLng: req.pickup_lng as number,
      distanceMeters: req.estimated_distance_m as number | null,
      fareKz: req.fare_estimate_kz as number | null,
      proposedFareKz: req.driver_proposed_fare_kz as number | null,
      vehicleType: req.vehicle_type === "carro" ? "carro" as const : "moto" as const,
      priceMode: req.price_mode as string,
      events: req.trip_events ?? [],
      arrivedAt: req.arrived_at as string | null,
      startedAt: req.started_at as string | null,
      completedAt: req.completed_at as string | null,
      reviewSubmitted: !!review,
      reviewRating: review?.rating ?? null,
      reviewComment: review?.comment ?? null,
    };
  });


export const submitMototaxiReview = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({
    requestId: z.string().uuid(),
    token: z.string().uuid(),
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().max(500).optional().default(""),
  }).parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const { data: ride, error: rideError } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .select("id, driver_id, status, passenger_token")
      .eq("id", data.requestId)
      .maybeSingle();
    if (rideError) throw new Error(rideError.message);
    if (!ride || ride.passenger_token !== data.token) throw new Error("Não foi possível confirmar esta viagem.");
    if (ride.status !== "concluida") throw new Error("Só podes avaliar depois de a viagem terminar.");
    const { data: existing } = await supabaseAdmin
      .from("mototaxi_ride_reviews")
      .select("id")
      .eq("ride_request_id", ride.id)
      .maybeSingle();
    if (existing) throw new Error("Esta viagem já foi avaliada. Obrigado!");
    const { error: insertError } = await supabaseAdmin
      .from("mototaxi_ride_reviews")
      .insert({
        ride_request_id: ride.id,
        driver_id: ride.driver_id,
        rating: data.rating,
        comment: data.comment.trim() || null,
      });
    if (insertError) {
      if (insertError.code === "23505") throw new Error("Esta viagem já foi avaliada. Obrigado!");
      throw new Error("Não foi possível guardar a avaliação. Tenta novamente.");
    }
    const { data: reviews, error: ratingsError } = await supabaseAdmin
      .from("mototaxi_ride_reviews")
      .select("rating")
      .eq("driver_id", ride.driver_id);
    if (ratingsError) throw new Error("A avaliação foi guardada, mas não foi possível atualizar a média.");
    const count = reviews?.length ?? 0;
    const average = count ? reviews!.reduce((sum, row) => sum + row.rating, 0) / count : data.rating;
    const { error: driverUpdateError } = await supabaseAdmin
      .from("mototaxi_drivers")
      .update({ rating: Math.round(average * 100) / 100 })
      .eq("id", ride.driver_id);
    if (driverUpdateError) throw new Error("A avaliação foi guardada, mas não foi possível atualizar a classificação do motoqueiro.");
    return { ok: true, rating: data.rating, averageRating: Math.round(average * 100) / 100, reviewCount: count };
  });

export const cancelRideRequest = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({ requestId: z.string().uuid(), token: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const { data: req, error: readError } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .select("id, status, passenger_token, created_at, trip_events, expires_at")
      .eq("id", data.requestId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!req || req.passenger_token !== data.token) throw new Error("Pedido não encontrado.");
    if (req.status !== "pendente") throw new Error("Este pedido já não está à espera de resposta.");

    const now = new Date().toISOString();
    const events = Array.isArray(req.trip_events)
      ? req.trip_events as Array<{ status: string; at: string; label?: string }>
      : [{ status: "pendente", at: req.created_at, label: "Pedido criado" }];
    const { data: updated, error: updateError } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .update({
        status: "cancelado",
        responded_at: now,
        trip_events: [...events, { status: "cancelado", at: now, label: "Pedido cancelado pelo passageiro" }],
      })
      .eq("id", req.id)
      .eq("passenger_token", data.token)
      .in("status", ["pendente", "aguarda_proposta", "proposta_enviada"])
      .select("id")
      .maybeSingle();
    if (updateError) throw new Error(updateError.message);
    if (!updated) throw new Error("O pedido já foi respondido ou expirou. Atualiza o estado da viagem.");
    return { ok: true };
  });

// ============ Motoqueiro (conta autenticada) ============

const driverProfileInput = z.object({
  fullName: z.string().trim().min(2, "Indica o teu nome completo").max(120),
  phone: z.string().trim().min(6, "Indica um telefone válido").max(40),
  province: z.string().trim().min(2).max(80),
  municipality: z.string().trim().min(2).max(80),
  vehicleType: z.enum(["moto", "carro"]).default("moto"),
  vehicleMake: z.string().trim().max(60).default(""),
  vehicleModel: z.string().trim().max(60).default(""),
  vehicleColor: z.string().trim().max(60).default(""),
  vehiclePlate: z.string().trim().max(20).default(""),
  biNumber: z.string().trim().transform(normalizeBi).refine((value) => /^[A-Z0-9]{14}$/.test(value), "O número do BI deve conter exatamente 14 caracteres."),
  photoPath: z.string().trim().max(500).nullable().optional(),
  vehiclePhotoPath: z.string().trim().max(500).nullable().optional(),
  licensePhotoPath: z.string().trim().max(500).nullable().optional(),
  biFrontPhotoPath: z.string().trim().max(500).nullable().optional(),
  biBackPhotoPath: z.string().trim().max(500).nullable().optional(),
  acceptedPaymentMethods: z.array(z.enum(["Dinheiro", "Multicaixa Express", "Transferência bancária", "TPA"])).min(1).max(4).default(["Dinheiro"]),
});

export const getMyDriverProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await (await transportContextClient(context.supabase as any))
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
    const { data: driverMunicipality, error: municipalityError } = await (await transportContextClient(context.supabase as any)).from("municipalities").select("id").eq("country", "Angola").eq("active", true).eq("province", data.province).eq("name", data.municipality).maybeSingle();
    if (municipalityError) throw new Error(municipalityError.message);
    if (!driverMunicipality) throw new Error("Seleciona uma província e um município válidos.");
    const { data: existing, error: readError } = await (await transportContextClient(context.supabase as any))
      .from("mototaxi_drivers")
      .select("id, approval_status, photo_path, vehicle_photo_path, vehicle_type, license_photo_path, bi_front_photo_path, bi_back_photo_path")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);

    const documentPaths = {
      license_photo_path: data.licensePhotoPath ?? existing?.license_photo_path ?? null,
      bi_front_photo_path: data.biFrontPhotoPath ?? existing?.bi_front_photo_path ?? null,
      bi_back_photo_path: data.biBackPhotoPath ?? existing?.bi_back_photo_path ?? null,
    };
    if (data.vehicleType === "carro") {
      for (const [label, path] of Object.entries(documentPaths)) {
        if (!path || !path.startsWith(`${context.userId}/`) || !/\.(jpg|jpeg|png|webp|pdf)$/i.test(path)) throw new Error(`Documento obrigatório em falta: ${label}.`);
        const { data: signed, error: documentError } = await (await transportContextClient(context.supabase as any)).storage.from("taxi-private-documents").createSignedUrl(path, 60);
        if (documentError || !signed?.signedUrl) throw new Error(`Documento não encontrado no armazenamento privado: ${label}.`);
      }
    }
    const values = {
      ...documentPaths,
      full_name: data.fullName,
      phone: data.phone,
      province: data.province,
      municipality: data.municipality,
      vehicle_type: data.vehicleType,
      vehicle_make: data.vehicleMake,
      vehicle_model: data.vehicleModel,
      vehicle_color: data.vehicleColor,
      vehicle_plate: data.vehiclePlate,
      bi_number: data.biNumber,
      photo_path: data.photoPath ?? existing?.photo_path ?? null,
      vehicle_photo_path: data.vehiclePhotoPath ?? existing?.vehicle_photo_path ?? null,
      accepted_payment_methods: data.acceptedPaymentMethods,
    };

    if (existing) {
      const { data: updated, error } = await (await transportContextClient(context.supabase as any))
        .from("mototaxi_drivers")
        .update(values)
        .eq("id", existing.id)
        .select("approval_status")
        .single();
      if (error) throw new Error(error.message);
      return { created: false, approvalStatus: (updated?.approval_status ?? existing.approval_status) as string };
    }

    const { data: created, error } = await (await transportContextClient(context.supabase as any))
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
    const { data: role, error: roleError } = await (await transportContextClient(context.supabase as any))
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .eq("role", "admin")
      .maybeSingle();
    if (roleError) throw new Error(roleError.message);
    if (!role) throw new Error("Acesso de administrador necessário.");

    const { data: current, error: currentError } = await (await transportContextClient(context.supabase as any))
      .from("mototaxi_drivers")
      .select("approval_status, bi_status, documents_status, test_drive_status, vehicle_type, license_photo_path, bi_front_photo_path, bi_back_photo_path")
      .eq("id", data.driverId)
      .maybeSingle();
    if (currentError) throw new Error(currentError.message);
    if (!current) throw new Error("Pedido de motoqueiro não encontrado.");

    if (data.action === "aprovar" && current.vehicle_type === "carro" && (!current.license_photo_path || !current.bi_front_photo_path || !current.bi_back_photo_path)) throw new Error("O taxista deve apresentar carta de condução e BI frente e verso antes da aprovação.");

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

    const { error } = await (await transportContextClient(context.supabase as any))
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
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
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
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    // O bloqueio transacional impede que uma alteração de disponibilidade concorra
    // com a aceitação de uma viagem em outro separador/dispositivo.
    const { data: result, error } = await (supabaseAdmin as any).rpc("set_mototaxi_driver_availability", {
      p_user_id: context.userId,
      p_available: data.available,
    });
    if (error) throw new Error(error.message);
    if (!result?.ok) throw new Error(result?.error ?? "Não foi possível alterar a disponibilidade.");
    return { ok: true };
  });

export const updateDriverLocation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ lat: geoLat, lng: geoLng, accuracyM: z.number().min(0).max(100000).optional(), headingDeg: z.number().min(0).max(360).nullable().optional(), speedMps: z.number().min(0).max(150).nullable().optional() }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const { data: driver, error: readError } = await supabaseAdmin
      .from("mototaxi_drivers")
      .select("id, approval_status, is_available")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!driver) throw new Error("Perfil de motoqueiro não encontrado.");
    if (driver.approval_status !== "aprovado") throw new Error("Ainda não estás aprovado.");
    const { data: activeRide, error: activeRideError } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .select("id")
      .eq("driver_id", driver.id)
      .in("status", ["aceite", "a_caminho", "chegou_passageiro", "em_viagem"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (activeRideError) throw new Error(activeRideError.message);
    if (!driver.is_available && !activeRide) throw new Error("Fica disponível antes de atualizar a localização.");

    const recordedAt = new Date().toISOString();
    const { data: updatedDriver, error: updateError } = await supabaseAdmin
      .from("mototaxi_drivers")
      .update({
        lat: data.lat,
        lng: data.lng,
        location_updated_at: recordedAt,
      })
      .eq("id", driver.id)
      .eq("is_available", true)
      .select("id")
      .maybeSingle();
    if (updateError) throw new Error(updateError.message);
    if (!updatedDriver) throw new Error("A disponibilidade mudou. Activa novamente antes de partilhar a localização.");

    // Associa a posição à viagem activa para que o passageiro autorizado
    // possa acompanhar apenas o veículo da sua própria viagem.
    // Guarda o ponto e os metadados GPS para histórico e acompanhamento.
    const { error: historyError } = await supabaseAdmin
      .from("mototaxi_driver_locations")
      .insert({
        driver_id: driver.id,
        ride_request_id: activeRide?.id ?? null,
        latitude: data.lat,
        longitude: data.lng,
        accuracy_m: data.accuracyM ?? null,
        heading_deg: data.headingDeg ?? null,
        speed_mps: data.speedMps ?? null,
        recorded_at: recordedAt,
      });
    if (historyError) throw new Error("A posição actual foi actualizada, mas não foi possível guardar o histórico GPS: " + historyError.message);
    return { ok: true, recordedAt };
  });

export const listDriverRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: driver, error: driverError } = await (await transportContextClient(context.supabase as any))
      .from("mototaxi_drivers")
      .select("id, is_available, vehicle_type")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (driverError) throw new Error(driverError.message);
    if (!driver) return { requests: [] };

    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const now = new Date().toISOString();
    const { data: expiredRequests, error: expiredReadError } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .select("id, created_at, trip_events, status")
      .eq("driver_id", driver.id)
      .in("status", ["pendente", "aguarda_proposta", "proposta_enviada"])
      .lte("expires_at", now);
    if (expiredReadError) throw new Error(expiredReadError.message);
    for (const expired of expiredRequests ?? []) {
      const events = Array.isArray(expired.trip_events)
        ? expired.trip_events as Array<{ status: string; at: string; label?: string }>
        : [{ status: "pendente", at: expired.created_at, label: "Pedido criado" }];
      const { error: expireError } = await supabaseAdmin
        .from("mototaxi_ride_requests")
        .update({
          status: "expirado",
          responded_at: now,
          trip_events: [...events, { status: "expirado", at: now, label: "Pedido expirou sem resposta do motoqueiro" }],
        })
        .eq("id", expired.id)
        .eq("driver_id", driver.id)
        .in("status", ["pendente", "aguarda_proposta", "proposta_enviada"])
        .lte("expires_at", now);
      if (expireError) throw new Error(expireError.message);
    }

    const { data, error } = await (await transportContextClient(context.supabase as any))
      .from("mototaxi_ride_requests")
      .select(
        "id, passenger_name, passenger_phone, pickup_lat, pickup_lng, pickup_description, destination_description, destination_lat, destination_lng, estimated_distance_m, fare_estimate_kz, driver_proposed_fare_kz, vehicle_type, price_mode, payment_method, trip_events, status, created_at, expires_at",
      )
      .eq("driver_id", driver.id)
      .in("status", ["pendente", "aguarda_proposta", "proposta_enviada", "aceite", "a_caminho", "chegou_passageiro", "em_viagem"])
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    const requests = (data ?? []).filter((r: { status: string; expires_at: string }) => {
      if (r.status === "pendente" || r.status === "aguarda_proposta") return driver.is_available && new Date(r.expires_at).getTime() > Date.now();
      if (r.status === "proposta_enviada") return new Date(r.expires_at).getTime() > Date.now();
      return true;
    });
    return { requests };
  });

export const proposeMototaxiFare = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ requestId: z.string().uuid(), fareKz: z.number().int().min(100).max(10_000_000) }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const { data: driver, error: driverError } = await (await transportContextClient(context.supabase as any)).from("mototaxi_drivers")
      .select("id, approval_status, is_available").eq("user_id", context.userId).maybeSingle();
    if (driverError) throw new Error(driverError.message);
    if (!driver || driver.approval_status !== "aprovado") throw new Error("Só um motorista aprovado pode propor um preço.");
    if (!driver.is_available) throw new Error("Fica disponível antes de responder ao pedido.");
    const { data: ride, error: rideError } = await supabaseAdmin.from("mototaxi_ride_requests")
      .select("id, status, expires_at, trip_events").eq("id", data.requestId).eq("driver_id", driver.id).maybeSingle();
    if (rideError) throw new Error(rideError.message);
    if (!ride || ride.status !== "aguarda_proposta") throw new Error("Este pedido já não está à espera de uma proposta.");
    const now = new Date().toISOString();
    if (new Date(ride.expires_at).getTime() <= Date.now()) throw new Error("O pedido expirou. Atualiza a lista de viagens.");
    const events = Array.isArray(ride.trip_events) ? ride.trip_events as Array<{ status: string; at: string; label?: string }> : [];
    const { data: updated, error } = await supabaseAdmin.from("mototaxi_ride_requests").update({
      status: "proposta_enviada", driver_proposed_fare_kz: data.fareKz, responded_at: now,
      expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
      trip_events: [...events, { status: "proposta_enviada", at: now, label: `Motorista propôs ${data.fareKz.toLocaleString("pt-AO")} Kz para este local` }],
    }).eq("id", ride.id).eq("driver_id", driver.id).eq("status", "aguarda_proposta").gt("expires_at", now).select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) throw new Error("O pedido expirou ou foi respondido noutro dispositivo.");
    return { ok: true, fareKz: data.fareKz };
  });

export const respondToMototaxiFareProposal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ requestId: z.string().uuid(), token: z.string().uuid(), accept: z.boolean() }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    // A confirmação e a reserva do motorista são transacionais no PostgreSQL.
    const { data: outcome, error } = await (supabaseAdmin as any).rpc("respond_mototaxi_fare_proposal", {
      p_request_id: data.requestId,
      p_passenger_user_id: context.userId,
      p_passenger_token: data.token,
      p_accept: data.accept,
    });
    if (error) throw new Error(error.message);
    const result = outcome as { ok?: boolean; error?: string; accepted?: boolean; fareKz?: number | null } | null;
    if (!result?.ok) throw new Error(result?.error ?? "Não foi possível responder à proposta.");
    return { ok: true, accepted: result.accepted === true, fareKz: result.fareKz ?? null };
  });

export const respondToRideRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ requestId: z.string().uuid(), accept: z.boolean() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    if (data.accept) {
      // A função PostgreSQL bloqueia o motorista e atualiza corrida/disponibilidade
      // na mesma transação, impedindo duas aceitações concorrentes.
      const { data: result, error } = await (supabaseAdmin as any).rpc("accept_mototaxi_ride_request", {
        p_request_id: data.requestId,
        p_user_id: context.userId,
      });
      if (error) throw new Error(error.message);
      if (!result?.ok) throw new Error(result?.error ?? "Não foi possível aceitar o pedido.");
      return { ok: true };
    }

    const { data: driver, error: driverError } = await supabaseAdmin
      .from("mototaxi_drivers")
      .select("id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (driverError) throw new Error(driverError.message);
    if (!driver) throw new Error("Perfil de motoqueiro não encontrado.");

    const { data: req, error } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .select("id, status, trip_events, created_at, expires_at")
      .eq("id", data.requestId)
      .eq("driver_id", driver.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!req) throw new Error("Pedido não encontrado.");
    if (!["pendente", "aguarda_proposta", "proposta_enviada"].includes(req.status)) throw new Error("Este pedido já foi respondido.");

    const now = new Date().toISOString();
    const events = Array.isArray(req.trip_events)
      ? req.trip_events as Array<{ status: string; at: string; label?: string }>
      : [{ status: "pendente", at: req.created_at, label: "Pedido criado" }];

    if (new Date(req.expires_at).getTime() <= Date.now()) {
      const { data: expired, error: expireError } = await supabaseAdmin
        .from("mototaxi_ride_requests")
        .update({
          status: "expirado",
          responded_at: now,
          trip_events: [...events, { status: "expirado", at: now, label: "Pedido expirou antes da resposta" }],
        })
        .eq("id", req.id)
        .eq("driver_id", driver.id)
        .eq("status", "pendente")
        .select("id")
        .maybeSingle();
      if (expireError) throw new Error(expireError.message);
      if (!expired) throw new Error("O pedido já foi respondido noutro dispositivo.");
      throw new Error("Este pedido já expirou. Atualiza a lista de viagens.");
    }

    const { data: updated, error: updateError } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .update({
        status: "recusado",
        responded_at: now,
        trip_events: [...events, { status: "recusado", at: now, label: "Pedido recusado pelo motoqueiro" }],
      })
      .eq("id", req.id)
      .eq("driver_id", driver.id)
      .eq("status", "pendente")
      .gt("expires_at", now)
      .select("id")
      .maybeSingle();
    if (updateError) throw new Error(updateError.message);
    if (!updated) throw new Error("O pedido expirou ou foi respondido noutro dispositivo. Atualiza a lista.");
    return { ok: true };
  });

// Atualiza a viagem passo a passo e regista cada alteração com data/hora.
export const advanceMototaxiRide = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    requestId: z.string().uuid(),
    nextStatus: z.enum(["a_caminho", "chegou_passageiro", "em_viagem", "concluida"]),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const { data: driver, error: driverError } = await (await transportContextClient(context.supabase as any))
      .from("mototaxi_drivers").select("id").eq("user_id", context.userId).maybeSingle();
    if (driverError) throw new Error(driverError.message);
    if (!driver) throw new Error("Perfil de motoqueiro não encontrado.");
    const { data: ride, error } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .select("id, driver_id, status, trip_events")
      .eq("id", data.requestId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!ride || ride.driver_id !== driver.id) throw new Error("Esta viagem não pertence à tua conta.");
    const allowed: Record<string, string> = {
      aceite: "a_caminho",
      a_caminho: "chegou_passageiro",
      chegou_passageiro: "em_viagem",
      em_viagem: "concluida",
    };
    if (allowed[ride.status] !== data.nextStatus) throw new Error("Esta etapa já foi registada ou não corresponde à etapa anterior.");
    const labels: Record<string, string> = {
      a_caminho: "Motoqueiro a caminho do passageiro",
      chegou_passageiro: "Motoqueiro chegou ao passageiro",
      em_viagem: "Viagem iniciada — a caminho do destino",
      concluida: "Passageiro chegou ao destino — viagem concluída",
    };
    const now = new Date().toISOString();
    const events = Array.isArray(ride.trip_events) ? ride.trip_events : [];
    const updates: TablesUpdate<"mototaxi_ride_requests"> = {
      status: data.nextStatus,
      trip_events: [...events, { status: data.nextStatus, at: now, label: labels[data.nextStatus] }],
    };
    if (data.nextStatus === "concluida") {
      const { data: fareRow } = await supabaseAdmin.from("mototaxi_ride_requests").select("fare_estimate_kz, commission_status").eq("id", ride.id).maybeSingle();
      const fare = Number(fareRow?.fare_estimate_kz ?? 0);
      const weekdayInAngola = new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Luanda", weekday: "short" }).format(new Date(now));
      const rate = weekdayInAngola === "Sat" || weekdayInAngola === "Sun" ? 7.6 : 4.5;
      // The status compare-and-set below prevents a second completion and duplicate commission calculation.
      if (fareRow?.commission_status !== "pago" && fareRow?.commission_status !== "isento") {
        updates["commission_rate_pct"] = rate;
        updates["commission_amount_kz"] = Math.round(fare * rate / 100);
        updates["commission_status"] = "pendente";
      }
    }
    if (data.nextStatus === "chegou_passageiro") updates["arrived_at"] = now;
    if (data.nextStatus === "em_viagem") updates["started_at"] = now;
    if (data.nextStatus === "concluida") updates["completed_at"] = now;
    const { data: updated, error: updateError } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .update(updates)
      .eq("id", ride.id)
      .eq("status", ride.status)
      .select("id")
      .maybeSingle();
    if (updateError) throw new Error(updateError.message);
    if (!updated) throw new Error("A viagem foi atualizada noutro dispositivo. Atualiza o painel.");
    if (data.nextStatus === "concluida") {
      const { data: current, error: countReadError } = await supabaseAdmin
        .from("mototaxi_drivers")
        .select("trips_count")
        .eq("id", driver.id)
        .maybeSingle();
      if (countReadError) throw new Error("A viagem foi concluída, mas não foi possível atualizar o total de viagens.");
      const { error: driverUpdateError } = await supabaseAdmin
        .from("mototaxi_drivers")
        .update({ trips_count: (current?.trips_count ?? 0) + 1, is_available: true })
        .eq("id", driver.id);
      if (driverUpdateError) throw new Error("A viagem foi concluída, mas não foi possível libertar a disponibilidade. Atualiza o painel e ativa a disponibilidade manualmente.");
    }
    return { ok: true, status: data.nextStatus, at: now };
  });


export const listMyMototaxiReports = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: driver, error: driverError } = await (await transportContextClient(context.supabase as any))
      .from("mototaxi_drivers")
      .select("id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (driverError) throw new Error(driverError.message);
    if (!driver) return { rides: [], totals: { completed: 0, fare: 0, commission: 0, pendingCommission: 0, paidCommission: 0 } };
    const { data, error } = await (await transportContextClient(context.supabase as any))
      .from("mototaxi_ride_requests")
      .select("id,passenger_name,passenger_phone,pickup_description,destination_description,estimated_distance_m,fare_estimate_kz,payment_method,commission_rate_pct,commission_amount_kz,commission_status,commission_paid_at,commission_payment_reference,commission_payment_date,commission_payment_proof_path,commission_payment_submitted_at,trip_events,status,created_at,accepted_at,arrived_at,started_at,completed_at")
      .eq("driver_id", driver.id)
      .order("created_at", { ascending: false })
      .limit(500);
    if (error) throw new Error(error.message);
    const rides = data ?? [];
    const completed = rides.filter((r: any) => r.status === "concluida");
    const fare = completed.reduce((sum: number, r: any) => sum + Number(r.fare_estimate_kz ?? 0), 0);
    const commission = completed.reduce((sum: number, r: any) => sum + Number(r.commission_amount_kz ?? Math.round(Number(r.fare_estimate_kz ?? 0) * Number(r.commission_rate_pct ?? 5) / 100)), 0);
    const pendingCommission = completed.filter((r: any) => !["pago", "isento", "em_analise"].includes(r.commission_status)).reduce((sum: number, r: any) => sum + Number(r.commission_amount_kz ?? 0), 0);
    const reviewCommission = completed.filter((r: any) => r.commission_status === "em_analise").reduce((sum: number, r: any) => sum + Number(r.commission_amount_kz ?? 0), 0);
    const paidCommission = completed.filter((r: any) => r.commission_status === "pago").reduce((sum: number, r: any) => sum + Number(r.commission_amount_kz ?? 0), 0);
    return { rides, totals: { completed: completed.length, fare, commission, pendingCommission, reviewCommission, paidCommission } };
  });



export const listMyMototaxiHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    page: z.number().int().min(0).max(100000),
    pageSize: z.number().int().min(10).max(50),
    status: z.enum([
      "todas",
      "concluida",
      "cancelado",
      "recusado",
      "expirado",
      "ativas",
      "pendente",
      "aguarda_proposta",
      "proposta_enviada",
    ]),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: driver, error: driverError } = await (await transportContextClient(context.supabase as any))
      .from("mototaxi_drivers")
      .select("id")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (driverError) throw new Error(driverError.message);
    if (!driver) return { rides: [], total: 0, page: data.page, pageSize: data.pageSize };

    const from = data.page * data.pageSize;
    const to = from + data.pageSize - 1;
    let query: any = (await transportContextClient(context.supabase as any))
      .from("mototaxi_ride_requests")
      .select("id,passenger_name,passenger_phone,pickup_description,destination_description,estimated_distance_m,fare_estimate_kz,payment_method,commission_rate_pct,commission_amount_kz,commission_status,trip_events,status,created_at,accepted_at,arrived_at,started_at,completed_at", { count: "exact" })
      .eq("driver_id", driver.id)
      .order("created_at", { ascending: false })
      .range(from, to);

    if (data.status === "ativas") {
      query = query.in("status", ["aceite", "a_caminho", "chegou_passageiro", "em_viagem"]);
    } else if (data.status !== "todas") {
      query = query.eq("status", data.status);
    }

    const { data: rides, error, count } = await query;
    if (error) throw new Error("Não foi possível carregar o histórico de viagens: " + error.message);
    return { rides: rides ?? [], total: count ?? 0, page: data.page, pageSize: data.pageSize };
  });


export const submitMototaxiCommissionPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    requestId: z.string().uuid(),
    amount: z.number().positive(),
    paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    proofPath: z.string().trim().min(1).max(500),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const { data: driver, error: driverError } = await (await transportContextClient(context.supabase as any))
      .from("mototaxi_drivers").select("id,full_name").eq("user_id", context.userId).maybeSingle();
    if (driverError) throw new Error(driverError.message);
    if (!driver) throw new Error("Perfil de motoqueiro não encontrado.");
    if (!data.proofPath.startsWith(`${context.userId}/${data.requestId}/`)) throw new Error("O comprovativo não pertence a esta viagem ou sessão.");
    const { data: ride, error: rideError } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .select("id,driver_id,status,commission_status,commission_amount_kz,commission_payment_submitted_at")
      .eq("id", data.requestId).maybeSingle();
    if (rideError) throw new Error(rideError.message);
    if (!ride || ride.driver_id !== driver.id) throw new Error("Viagem não encontrada na tua conta.");
    if (ride.status !== "concluida") throw new Error("Só podes regularizar comissões de viagens concluídas.");
    if (ride.commission_status === "pago" || ride.commission_status === "isento") throw new Error("Esta comissão já está regularizada.");
    if (ride.commission_status === "em_analise" || ride.commission_payment_submitted_at) throw new Error("O comprovativo desta comissão já foi enviado e está em análise.");
    const amount = Number(ride.commission_amount_kz ?? 0);
    if (amount <= 0 || Math.abs(amount - data.amount) > 0.01) throw new Error("O valor deve corresponder exatamente à comissão calculada pelo sistema.");
    const { data: updated, error: updateError } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .update({
        commission_status: "em_analise",
        commission_payment_date: data.paidOn,
        commission_payment_proof_path: data.proofPath,
        commission_payment_submitted_at: new Date().toISOString(),
      })
      .eq("id", ride.id)
      .eq("driver_id", driver.id)
      .eq("commission_status", "pendente")
      .select("id").maybeSingle();
    if (updateError) throw new Error(updateError.message);
    if (!updated) throw new Error("O estado da comissão mudou. Atualiza o painel e verifica o relatório.");
    const { error: notificationError } = await supabaseAdmin.from("notifications").insert({
      recipient: "admin",
      type: "mototaxi_comissao_comprovativo",
      message: `Novo comprovativo de comissão Mototáxi: ${driver.full_name}, ${amount} Kz, pagamento em ${data.paidOn}. Aguarda análise e aprovação.`,
      metadata: { mototaxi_ride_id: ride.id, driver_id: driver.id, amount, payment_date: data.paidOn },
    });
    if (notificationError) console.error("Não foi possível criar a notificação do comprovativo Mototáxi:", notificationError.message);
    return { ok: true };
  });

// ============ Administração (aproveitar/rejeitar motoqueiros) ============

async function requireAdminRole(context: { supabase: any; userId: string }) {
  const { data: isAdmin } = await (await transportContextClient(context.supabase as any)).rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (!isAdmin) throw new Error("Apenas o administrador pode fazer isto.");
}


export const getAdminMototaxiReports = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdminRole(context);
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const { data, error } = await supabaseAdmin.from("mototaxi_ride_requests").select("*").order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const rides = data ?? [];
    if (!rides.length) return { rides: [] };
    const driverIds = [...new Set(rides.map((r: any) => r.driver_id).filter(Boolean))];
    const rideIds = rides.map((r: any) => r.id);
    const [driverResult, reviewResult] = await Promise.all([
      driverIds.length ? supabaseAdmin.from("mototaxi_drivers").select("id,full_name,phone,municipality").in("id", driverIds) : Promise.resolve({ data: [], error: null }),
      supabaseAdmin.from("mototaxi_ride_reviews").select("ride_request_id,rating,comment,created_at").in("ride_request_id", rideIds),
    ]);
    if (driverResult.error) throw new Error(driverResult.error.message);
    if (reviewResult.error) throw new Error(reviewResult.error.message);
    const driversById = new Map((driverResult.data ?? []).map((d: any) => [d.id, d]));
    const reviewsByRide = new Map((reviewResult.data ?? []).map((r: any) => [r.ride_request_id, r]));
    return { rides: rides.map((ride: any) => ({
      ...ride,
      mototaxi_drivers: driversById.get(ride.driver_id) ?? null,
      mototaxi_ride_reviews: reviewsByRide.get(ride.id) ?? null,
    })) };
  });


export const adminMarkMototaxiCommissionPaid = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    rideId: z.string().uuid(),
    reference: z.string().trim().max(160).optional().default("926892288"),
  }).parse(data))
  .handler(async ({ data, context }) => {
    await requireAdminRole(context);
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const { data: ride, error: readError } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .select("id,status,commission_status,commission_payment_proof_path")
      .eq("id", data.rideId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!ride || ride.status !== "concluida") throw new Error("Só podes liquidar a comissão de uma viagem concluída.");
    if (ride.commission_status !== "em_analise" || !ride.commission_payment_proof_path) {
      throw new Error("Antes de aprovar, abre e verifica o comprovativo enviado pelo motoqueiro.");
    }
    const { data: updated, error } = await supabaseAdmin.from("mototaxi_ride_requests").update({
      commission_status: "pago",
      commission_paid_at: new Date().toISOString(),
      commission_payment_reference: data.reference.trim() || "926892288",
    }).eq("id", data.rideId).eq("commission_status", "em_analise").select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) throw new Error("O estado do pagamento foi alterado. Atualiza o relatório.");
    return { ok: true };
  });


export const getAdminMototaxiCommissionProofUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ rideId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await requireAdminRole(context);
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const { data: ride, error } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .select("id,commission_status,commission_payment_proof_path")
      .eq("id", data.rideId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!ride || ride.commission_status !== "em_analise" || !ride.commission_payment_proof_path) {
      throw new Error("Não existe comprovativo pendente de análise para esta viagem.");
    }
    const { data: signed, error: signedError } = await supabaseAdmin.storage
      .from("mototaxi-commission-proofs")
      .createSignedUrl(ride.commission_payment_proof_path, 600);
    if (signedError || !signed?.signedUrl) throw new Error("Não foi possível gerar um acesso seguro ao comprovativo.");
    return { url: signed.signedUrl };
  });


export const adminRejectMototaxiCommissionPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ rideId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await requireAdminRole(context);
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const { data: ride, error: readError } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .select("id,status,commission_status,commission_payment_proof_path")
      .eq("id", data.rideId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!ride || ride.status !== "concluida") throw new Error("Só podes rever comissões de viagens concluídas.");
    if (ride.commission_status !== "em_analise" || !ride.commission_payment_proof_path) {
      throw new Error("Esta viagem não tem um comprovativo pendente de análise.");
    }
    const { data: updated, error } = await supabaseAdmin.from("mototaxi_ride_requests").update({
      commission_status: "pendente",
      commission_payment_date: null,
      commission_payment_proof_path: null,
      commission_payment_submitted_at: null,
    }).eq("id", data.rideId).eq("commission_status", "em_analise").select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!updated) throw new Error("O estado do pagamento foi alterado. Atualiza o relatório.");
    return { ok: true };
  });

export const adminListMototaxiDrivers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdminRole(context);
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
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
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const { error } = await supabaseAdmin
      .from("mototaxi_drivers")
      .update({ approval_status: data.status })
      .eq("id", data.driverId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getAdminTaxiDocumentUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ driverId: z.string().uuid(), kind: z.enum(["license", "bi_front", "bi_back"]) }).parse(data))
  .handler(async ({ data, context }) => {
    await requireAdminRole(context);
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const { data: driver, error } = await supabaseAdmin.from("mototaxi_drivers")
      .select("vehicle_type, license_photo_path, bi_front_photo_path, bi_back_photo_path")
      .eq("id", data.driverId).maybeSingle();
    if (error || !driver || driver.vehicle_type !== "carro") throw new Error("Taxista não encontrado.");
    const path = data.kind === "license" ? driver.license_photo_path : data.kind === "bi_front" ? driver.bi_front_photo_path : driver.bi_back_photo_path;
    if (!path) throw new Error("Documento ainda não enviado.");
    const result = await supabaseAdmin.storage.from("taxi-private-documents").createSignedUrl(path, 120);
    if (result.error || !result.data?.signedUrl) throw new Error("Não foi possível abrir o documento.");
    return { url: result.data.signedUrl };
  });

// Pedido iniciado pelo motorista depois de ler o QR do passageiro.
// Usa as colunas já utilizadas pelo fluxo normal de viagens; não depende da migração opcional request_origin.
const QR_DRIVER_TRIP_MARKER = "[BAZAR_SEGURO_QR_DRIVER_INITIATED]";


export const createDriverInitiatedRideRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    passengerCardToken: z.string().regex(/^[a-f0-9]{64}$/),
    destinationDescription: z.string().trim().min(2, "Indica o destino.").max(240),
    fareKz: z.number().int().min(100).max(10_000_000),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const { data: driver, error: driverError } = await supabaseAdmin
      .from("mototaxi_drivers")
      .select("id,user_id,full_name,phone,vehicle_type,approval_status,is_available,municipality")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (driverError) throw new Error("Não foi possível consultar o perfil do motorista: " + driverError.message);
    if (!driver || driver.approval_status !== "aprovado") throw new Error("É necessário ter um perfil de motorista aprovado.");
    if (!driver.is_available) throw new Error("Activa o estado 'Disponível' no painel do motorista antes de criar a viagem.");

    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data.passengerCardToken));
    const tokenHash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
    const { data: card, error: cardError } = await supabaseAdmin
      .from("safety_cards")
      .select("user_id,holder_id,category,status,expires_at")
      .eq("token_hash", tokenHash)
      .maybeSingle();
    if (cardError) throw new Error("Não foi possível validar o cartão: " + cardError.message);
    if (!card || card.category !== "passageiro" || card.status !== "ACTIVO" || new Date(card.expires_at).getTime() <= Date.now())
      throw new Error("O QR lido não pertence a um cartão de passageiro activo.");
    if (card.user_id === context.userId) throw new Error("Não podes criar uma viagem para o teu próprio cartão.");

    const { data: passenger, error: passengerError } = await supabaseAdmin
      .from("mototaxi_passengers")
      .select("id,user_id,full_name,phone,bi_status")
      .eq("id", card.holder_id)
      .maybeSingle();
    if (passengerError) throw new Error("Não foi possível consultar o cadastro do passageiro: " + passengerError.message);
    if (!passenger || passenger.user_id !== card.user_id || passenger.bi_status !== "verificado")
      throw new Error("O cartão não está associado a um cadastro de passageiro verificado.");

    const now = new Date().toISOString();
    const passengerToken = crypto.randomUUID();
    const vehicleType = driver.vehicle_type === "carro" ? "carro" : "moto";
    const pickupDescription = driver.municipality
      ? "Local de partida não georreferenciado — município: " + driver.municipality
      : "Local de partida não georreferenciado — registo presencial por QR";
    const { data: request, error: insertError } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .insert({
        passenger_token: passengerToken,
        driver_id: driver.id,
        passenger_name: passenger.full_name,
        passenger_phone: passenger.phone,
        pickup_lat: null,
        pickup_lng: null,
        pickup_description: pickupDescription,
        destination_description: data.destinationDescription,
        destination_lat: null,
        destination_lng: null,
        estimated_distance_m: null,
        fare_estimate_kz: data.fareKz,
        driver_proposed_fare_kz: null,
        vehicle_type: vehicleType,
        price_mode: "manual",
        passenger_user_id: passenger.user_id,
        payment_method: "Dinheiro",
        commission_rate_pct: 5,
        commission_amount_kz: Math.round(data.fareKz * 0.05),
        accepted_at: now,
        responded_at: now,
        started_at: now,
        trip_events: [{ status: "em_viagem", at: now, label: QR_DRIVER_TRIP_MARKER + " Viagem iniciada presencialmente pelo motorista após leitura do QR; destino e preço registados manualmente; sem GPS nem confirmação digital do passageiro." }],
        status: "em_viagem",
      })
      .select("id,fare_estimate_kz")
      .single();
    if (insertError || !request) throw new Error("A base de dados recusou a criação da viagem: " + (insertError?.message ?? "sem registo de confirmação"));

    const { error: availabilityError } = await supabaseAdmin
      .from("mototaxi_drivers")
      .update({ is_available: false })
      .eq("id", driver.id)
      .eq("is_available", true);
    if (availabilityError) console.error("Viagem criada, mas não foi possível actualizar a disponibilidade:", availabilityError.message);

    return {
      requestId: request.id,
      fareKz: Number(request.fare_estimate_kz ?? data.fareKz),
      passengerName: passenger.full_name,
    };
  });

export const listMyIncomingDriverRideRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const { data, error } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .select("id,driver_id,passenger_name,pickup_lat,pickup_lng,pickup_description,destination_description,estimated_distance_m,fare_estimate_kz,vehicle_type,trip_events,created_at,expires_at")
      .eq("passenger_user_id", context.userId)
      .eq("status", "pendente")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false });
    if (error) throw new Error("Não foi possível consultar os pedidos recebidos: " + error.message);
    const qrRequests = (data ?? []).filter(request =>
      Array.isArray(request.trip_events) &&
      request.trip_events.some((event: any) => typeof event?.label === "string" && event.label.includes(QR_DRIVER_TRIP_MARKER))
    );
    const requests = await Promise.all(qrRequests.map(async request => {
      const { data: driver } = await supabaseAdmin.from("mototaxi_drivers")
        .select("full_name,phone,vehicle_make,vehicle_model,vehicle_color,vehicle_plate")
        .eq("id", request.driver_id).maybeSingle();
      return { ...request, driver };
    }));
    return { requests };
  });

export const respondToDriverInitiatedRideRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ requestId: z.string().uuid(), accept: z.boolean() }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const supabaseAdmin = withTransportTables(lovableAdmin);
    const { data: request, error: readError } = await supabaseAdmin
      .from("mototaxi_ride_requests")
      .select("id,driver_id,status,expires_at,trip_events")
      .eq("id", data.requestId)
      .eq("passenger_user_id", context.userId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!request || request.status !== "pendente" || !Array.isArray(request.trip_events) ||
        !request.trip_events.some((event: any) => typeof event?.label === "string" && event.label.includes(QR_DRIVER_TRIP_MARKER)))
      throw new Error("Pedido de viagem não encontrado ou já respondido.");
    const now = new Date().toISOString();
    if (new Date(request.expires_at).getTime() <= Date.now()) throw new Error("Este pedido expirou.");
    if (data.accept) {
      const { data: driver, error: driverError } = await supabaseAdmin.from("mototaxi_drivers")
        .select("id,approval_status,is_available")
        .eq("id", request.driver_id).maybeSingle();
      if (driverError) throw new Error(driverError.message);
      if (!driver || driver.approval_status !== "aprovado" || !driver.is_available)
        throw new Error("O motorista já não está disponível para esta viagem.");
      const { data: activeRide, error: activeError } = await supabaseAdmin.from("mototaxi_ride_requests")
        .select("id").eq("driver_id", request.driver_id)
        .in("status", ["aceite","a_caminho","chegou_passageiro","em_viagem"]).limit(1);
      if (activeError) throw new Error(activeError.message);
      if (activeRide?.length) throw new Error("O motorista já tem outra viagem activa.");
    }
    const events = [...request.trip_events, {
      status: data.accept ? "aceite" : "recusado",
      at: now,
      label: data.accept ? "Passageiro aceitou o pedido QR." : "Passageiro recusou o pedido QR.",
    }];
    const { data: updated, error: updateError } = await supabaseAdmin.from("mototaxi_ride_requests")
      .update({
        status: data.accept ? "aceite" : "recusado",
        responded_at: now,
        ...(data.accept ? { accepted_at: now } : {}),
        trip_events: events,
      })
      .eq("id", request.id)
      .eq("passenger_user_id", context.userId)
      .eq("status", "pendente")
      .select("id")
      .maybeSingle();
    if (updateError) throw new Error(updateError.message);
    if (!updated) throw new Error("O pedido foi respondido noutro dispositivo. Actualiza a página.");
    if (data.accept) {
      const { error: driverUpdateError } = await supabaseAdmin.from("mototaxi_drivers")
        .update({ is_available: false }).eq("id", request.driver_id).eq("is_available", true);
      if (driverUpdateError) throw new Error("A viagem foi aceite, mas não foi possível actualizar a disponibilidade do motorista.");
    }
    return { ok: true, accepted: data.accept };
  });


/**
 * SOS bilateral: only the passenger or assigned driver of an active ride may
 * create an alert. The alert is persisted before attempting WhatsApp delivery.
 */
export const createMototaxiEmergencyAlert = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    requestId: z.string().uuid(),
    actor: z.enum(["passageiro", "motorista"]),
    latitude: geoLat.optional(),
    longitude: geoLng.optional(),
    accuracy: z.number().min(0).max(100000).optional(),
  }).refine((value) => (value.latitude === undefined) === (value.longitude === undefined), {
    message: "As coordenadas GPS estão incompletas.",
  }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const db = await transportContextClient(lovableAdmin);
    const { data: ride, error: rideError } = await db
      .from("mototaxi_ride_requests")
      .select("id,driver_id,passenger_user_id,passenger_name,passenger_phone,pickup_description,destination_description,pickup_lat,pickup_lng,status,created_at")
      .eq("id", data.requestId)
      .maybeSingle();
    if (rideError) throw new Error(rideError.message);
    if (!ride) throw new Error("Viagem não encontrada.");
    if (!["aceite", "a_caminho", "chegou_passageiro", "em_viagem"].includes(ride.status)) {
      throw new Error("O SOS só pode ser utilizado numa viagem aceite e ainda activa.");
    }

    let actorName = "";
    let actorPhone = "";
    let fallbackLat: number | null = ride.pickup_lat ?? null;
    let fallbackLng: number | null = ride.pickup_lng ?? null;
    let locationSource = "localizacao_indisponivel";

    if (data.actor === "passageiro") {
      if (ride.passenger_user_id !== context.userId) throw new Error("Esta viagem não pertence à tua conta de passageiro.");
      const { data: passenger, error } = await db.from("mototaxi_passengers")
        .select("full_name,phone").eq("user_id", context.userId).maybeSingle();
      if (error) throw new Error(error.message);
      if (!passenger) throw new Error("Perfil de passageiro não encontrado.");
      actorName = passenger.full_name || ride.passenger_name || "Passageiro";
      actorPhone = passenger.phone || ride.passenger_phone || "";
      locationSource = "origem_da_viagem";
    } else {
      const { data: driver, error } = await db.from("mototaxi_drivers")
        .select("id,user_id,full_name,phone,lat,lng").eq("user_id", context.userId).maybeSingle();
      if (error) throw new Error(error.message);
      if (!driver || driver.id !== ride.driver_id) throw new Error("Esta viagem não está associada à tua conta de motorista.");
      actorName = driver.full_name || "Motorista";
      actorPhone = driver.phone || "";
      if (typeof driver.lat === "number" && typeof driver.lng === "number") {
        fallbackLat = driver.lat;
        fallbackLng = driver.lng;
        locationSource = "ultima_localizacao_do_motorista";
      }
    }

    const latitude = data.latitude ?? fallbackLat ?? undefined;
    const longitude = data.longitude ?? fallbackLng ?? undefined;
    if (data.latitude !== undefined) locationSource = "gps_do_dispositivo";

    const { data: alert, error: insertError } = await db.from("mototaxi_emergency_alerts").insert({
      ride_request_id: ride.id,
      actor_role: data.actor,
      actor_user_id: context.userId,
      actor_name: actorName,
      actor_phone: actorPhone,
      latitude: latitude ?? null,
      longitude: longitude ?? null,
      location_accuracy_m: data.accuracy ?? null,
      location_source: locationSource,
      whatsapp_status: "pending",
    }).select("id").single();
    if (insertError || !alert) throw new Error("Não foi possível registar o alerta SOS: " + (insertError?.message ?? "erro desconhecido"));

    const mapLink = latitude !== undefined && longitude !== undefined
      ? `https://www.google.com/maps?q=${latitude},${longitude}`
      : "Localização GPS indisponível";
    const message = [
      "🚨 ALERTA DE EMERGÊNCIA — BAZAR SEGURO",
      `Alerta: ${alert.id}`,
      `Accionado por: ${data.actor === "passageiro" ? "PASSAGEIRO" : "MOTOTAXISTA"}`,
      `Nome: ${actorName}`,
      `Telefone: ${actorPhone || "Não indicado"}`,
      `Viagem: ${ride.id}`,
      `Estado: ${ride.status}`,
      `Origem: ${ride.pickup_description || "Não indicada"}`,
      `Destino: ${ride.destination_description || "Não indicado"}`,
      `Passageiro: ${ride.passenger_name || "Não indicado"} — ${ride.passenger_phone || "Sem telefone"}`,
      `Localização (${locationSource}): ${mapLink}`,
      `Precisão GPS: ${data.accuracy !== undefined ? Math.round(data.accuracy) + " m" : "Não disponível"}`,
      `Hora: ${new Date().toLocaleString("pt-AO", { timeZone: "Africa/Luanda" })}`,
      "Contactar imediatamente os intervenientes e avaliar necessidade de encaminhar assistência.",
    ].join("\n");

    // O número receptor é actualmente o mesmo número ligado como remetente.
    // Não tentar enviar para si próprio: guardar o alerta e deixar WhatsApp pendente.
    // A activação do envio fica para quando existir um número receptor separado.
    const { error: pendingUpdateError } = await db.from("mototaxi_emergency_alerts")
      .update({
        whatsapp_status: "pending",
        whatsapp_message_id: null,
        whatsapp_error: "Envio WhatsApp adiado: falta configurar um número receptor separado.",
      })
      .eq("id", alert.id);
    if (pendingUpdateError) {
      console.error("[mototaxi-sos] alert saved but pending status update failed:", pendingUpdateError.message);
    }
    return { alertId: alert.id as string, alertRecorded: true, whatsappSent: false };
  });


/**
 * Lista SOS para o painel administrativo. Os registos são lidos apenas no servidor.
 */
export const getAdminMototaxiEmergencyAlerts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdminRole(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = await transportContextClient(supabaseAdmin);
    const { data: alerts, error } = await db.from("mototaxi_emergency_alerts")
      .select("id,ride_request_id,actor_role,actor_user_id,actor_name,actor_phone,latitude,longitude,location_accuracy_m,location_source,whatsapp_status,admin_status,created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    const rideIds = [...new Set((alerts ?? []).map((item: any) => item.ride_request_id).filter(Boolean))];
    let ridesById = new Map<string, any>();
    if (rideIds.length) {
      const { data: rides, error: ridesError } = await db.from("mototaxi_ride_requests")
        .select("id,passenger_name,passenger_phone,pickup_description,destination_description,status,driver_id")
        .in("id", rideIds);
      if (ridesError) throw new Error(ridesError.message);
      ridesById = new Map((rides ?? []).map((ride: any) => [ride.id, ride]));
    }
    const driverIds = [...new Set([...ridesById.values()].map((ride: any) => ride.driver_id).filter(Boolean))];
    let driversById = new Map<string, any>();
    if (driverIds.length) {
      const { data: drivers, error: driversError } = await db.from("mototaxi_drivers")
        .select("id,full_name,phone")
        .in("id", driverIds);
      if (driversError) throw new Error(driversError.message);
      driversById = new Map((drivers ?? []).map((driver: any) => [driver.id, driver]));
    }
    return {
      alerts: (alerts ?? []).map((alert: any) => {
        const ride = ridesById.get(alert.ride_request_id) ?? null;
        return { ...alert, ride, driver: ride?.driver_id ? driversById.get(ride.driver_id) ?? null : null };
      }),
    };
  });

export const setAdminMototaxiEmergencyAlertStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    alertId: z.string().uuid(),
    status: z.enum(["em_atendimento", "resolvido"]),
  }).parse(data))
  .handler(async ({ data, context }) => {
    await requireAdminRole(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = await transportContextClient(supabaseAdmin);
    const { error } = await db.from("mototaxi_emergency_alerts")
      .update({ admin_status: data.status })
      .eq("id", data.alertId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/**
 * Creates one administrative duration alert per ride once a trip in progress
 * exceeds its time-of-day threshold. The clock starts at started_at only.
 * Daytime is 06:00–17:59 (60 min); nighttime is 18:00–05:59 (30 min).
 */
export const getAdminMototaxiDurationAlerts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdminRole(context);
    const { supabaseAdmin: lovableAdmin } = await import("@/integrations/supabase/client.server");
    const { withTransportTables } = await import("@/integrations/supabase/transport.server");
    const db = withTransportTables(lovableAdmin);
    const now = Date.now();
    const { data: activeRides, error: ridesError } = await db
      .from("mototaxi_ride_requests")
      .select("id,started_at")
      .eq("status", "em_viagem")
      .not("started_at", "is", null);
    if (ridesError) throw new Error(ridesError.message);

    const overdue = (activeRides ?? []).flatMap((ride: any) => {
      const startedAt = new Date(ride.started_at).getTime();
      if (!Number.isFinite(startedAt)) return [];
      const localHour = Number(new Intl.DateTimeFormat("en-GB", {
        timeZone: "Africa/Luanda", hour: "2-digit", hourCycle: "h23",
      }).format(new Date(startedAt)));
      const thresholdMinutes = localHour >= 6 && localHour < 18 ? 60 : 30;
      const elapsedMinutes = Math.floor((now - startedAt) / 60000);
      if (elapsedMinutes < thresholdMinutes) return [];
      return [{
        ride_request_id: ride.id,
        started_at: ride.started_at,
        threshold_minutes: thresholdMinutes,
        elapsed_minutes: elapsedMinutes,
      }];
    });

    if (overdue.length) {
      const { error: insertError } = await db
        .from("mototaxi_trip_duration_alerts")
        .upsert(overdue, { onConflict: "ride_request_id", ignoreDuplicates: true });
      if (insertError) throw new Error(insertError.message);
    }

    const { data: alerts, error: alertsError } = await db
      .from("mototaxi_trip_duration_alerts")
      .select("id,ride_request_id,started_at,threshold_minutes,elapsed_minutes,admin_status,created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (alertsError) throw new Error(alertsError.message);
    return { alerts: alerts ?? [] };
  });
