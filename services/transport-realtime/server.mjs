import http from "node:http";
import { URL } from "node:url";
import postgres from "postgres";
import { WebSocket, WebSocketServer } from "ws";
import { SignJWT, jwtVerify } from "jose";

const PORT = Number(process.env.PORT || 8787);
const DATABASE_URL = process.env.DATABASE_URL;
const SUPABASE_URL = String(process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
const WS_TICKET_SECRET = process.env.WS_TICKET_SECRET || "";
const OSRM_BASE_URL = String(process.env.OSRM_BASE_URL || "https://router.project-osrm.org").replace(/\/$/, "");
const ALLOWED_ORIGINS = new Set(String(process.env.CORS_ORIGINS || "").split(",").map((v) => v.trim()).filter(Boolean));
const ACTIVE_STATUSES = ["aceite", "a_caminho", "chegou_passageiro", "em_viagem"];
const encoder = new TextEncoder();

if (!DATABASE_URL || !SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || encoder.encode(WS_TICKET_SECRET).length < 32) {
  throw new Error("Configure DATABASE_URL, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY e WS_TICKET_SECRET (mínimo 32 bytes).");
}

const sql = postgres(DATABASE_URL, { max: 10, idle_timeout: 20, connect_timeout: 10, ssl: "require", prepare: false });
const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
const rooms = new Map();
const lastPublishByUser = new Map();
const etaCache = new Map();

function json(res, status, payload) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" });
  res.end(JSON.stringify(payload));
}

function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("access-control-allow-origin", origin);
    res.setHeader("vary", "Origin");
    res.setHeader("access-control-allow-headers", "authorization,content-type");
    res.setHeader("access-control-allow-methods", "GET,POST,OPTIONS");
  }
  if (req.method === "OPTIONS") {
    res.writeHead(origin && !ALLOWED_ORIGINS.has(origin) ? 403 : 204);
    res.end();
    return true;
  }
  return false;
}

async function readJson(req) {
  let body = "";
  for await (const chunk of req) {
    body += chunk;
    if (body.length > 8192) throw Object.assign(new Error("Pedido demasiado grande."), { status: 413 });
  }
  try { return body ? JSON.parse(body) : {}; }
  catch { throw Object.assign(new Error("JSON inválido."), { status: 400 }); }
}

function bearer(req) {
  const value = req.headers.authorization || "";
  return value.startsWith("Bearer ") ? value.slice(7) : "";
}

async function authenticate(req) {
  const token = bearer(req);
  if (!token) throw Object.assign(new Error("Sessão necessária."), { status: 401 });
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { authorization: `Bearer ${token}`, apikey: SUPABASE_PUBLISHABLE_KEY },
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) throw Object.assign(new Error("Sessão inválida ou expirada."), { status: 401 });
  const user = await response.json();
  if (!user?.id) throw Object.assign(new Error("Identidade não encontrada."), { status: 401 });
  return { id: user.id, token };
}

async function getRide(rideId) {
  const rows = await sql`
    select r.id, r.driver_id, d.user_id as driver_user_id,
           r.passenger_user_id, r.passenger_token, r.status,
           r.pickup_lat, r.pickup_lng, r.destination_lat, r.destination_lng,
           r.destination_description
      from public.mototaxi_ride_requests r
      join public.mototaxi_drivers d on d.id = r.driver_id
     where r.id = ${rideId}::uuid
     limit 1
  `;
  return rows[0] || null;
}

async function authorizeRide(rideId, { userId, passengerToken }) {
  const ride = await getRide(rideId);
  if (!ride || !ACTIVE_STATUSES.includes(ride.status)) throw Object.assign(new Error("Viagem activa não encontrada."), { status: 404 });
  const driver = !!userId && ride.driver_user_id === userId;
  const passenger = !!userId && ride.passenger_user_id === userId;
  const tokenPassenger = !!passengerToken && ride.passenger_token === passengerToken;
  if (!driver && !passenger && !tokenPassenger) throw Object.assign(new Error("Sem permissão para acompanhar esta viagem."), { status: 403 });
  return { ride, role: driver ? "driver" : "passenger", userId: userId || null };
}

async function createTicket(rideId, claims) {
  return new SignJWT({ ride_id: rideId, role: claims.role, sub: claims.userId || "passenger-token", passenger_token: claims.passengerToken || null })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("60s")
    .setIssuer("bazar-transport-realtime")
    .setAudience("bazar-ride-live")
    .sign(encoder.encode(WS_TICKET_SECRET));
}

async function verifyTicket(ticket, rideId) {
  const { payload } = await jwtVerify(ticket, encoder.encode(WS_TICKET_SECRET), {
    issuer: "bazar-transport-realtime", audience: "bazar-ride-live",
  });
  if (payload.ride_id !== rideId || !["driver", "passenger"].includes(payload.role)) {
    throw Object.assign(new Error("Ticket de acompanhamento inválido."), { status: 401 });
  }
  return payload;
}

function haversineMeters(aLat, aLng, bLat, bLng) {
  const rad = (n) => n * Math.PI / 180;
  const dLat = rad(bLat - aLat), dLng = rad(bLng - aLng);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function routeMetrics(fromLat, fromLng, toLat, toLng) {
  try {
    const url = `${OSRM_BASE_URL}/route/v1/driving/${fromLng},${fromLat};${toLng},${toLat}?overview=false&alternatives=false&steps=false`;
    const response = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (response.ok) {
      const data = await response.json();
      const route = data.routes?.[0];
      if (route && Number.isFinite(route.duration) && Number.isFinite(route.distance)) {
        return { etaSeconds: Math.max(0, Math.round(route.duration)), distanceMeters: Math.max(0, Math.round(route.distance)), etaSource: "osrm" };
      }
    }
  } catch { /* fallback below */ }
  const distanceMeters = haversineMeters(fromLat, fromLng, toLat, toLng) * 1.35;
  return { etaSeconds: Math.round(distanceMeters / (25_000 / 3600)), distanceMeters: Math.round(distanceMeters), etaSource: "estimativa" };
}

async function buildLocationEvent(ride, location) {
  let target = null;
  if (ride.status === "em_viagem" && ride.destination_lat != null && ride.destination_lng != null) {
    target = { lat: Number(ride.destination_lat), lng: Number(ride.destination_lng) };
  } else if (ride.pickup_lat != null && ride.pickup_lng != null) {
    target = { lat: Number(ride.pickup_lat), lng: Number(ride.pickup_lng) };
  }
  let eta = { etaSeconds: null, distanceMeters: null, etaSource: "indisponível" };
  if (target && ride.status !== "chegou_passageiro") {
    const cached = etaCache.get(ride.id);
    if (cached && cached.status === ride.status && Date.now() - cached.at < 15000) {
      eta = cached.value;
    } else {
      eta = await routeMetrics(location.lat, location.lng, target.lat, target.lng);
      etaCache.set(ride.id, { status: ride.status, at: Date.now(), value: eta });
    }
  } else if (ride.status === "chegou_passageiro") {
    eta = { etaSeconds: 0, distanceMeters: 0, etaSource: "estado da viagem" };
  }
  return { type: "location", rideId: ride.id, status: ride.status, ...location, ...eta, sentAt: new Date().toISOString() };
}

function broadcast(rideId, payload) {
  const room = rooms.get(rideId);
  if (!room) return;
  const encoded = JSON.stringify(payload);
  for (const client of room) {
    if (client.readyState === WebSocket.OPEN) client.send(encoded);
  }
}

async function latestLocation(rideId) {
  const rows = await sql`
    select l.lat, l.lng, l.accuracy_m, l.heading, l.speed_mps, l.recorded_at
      from public.mototaxi_live_locations l
      join public.mototaxi_ride_requests r on r.driver_id = l.driver_id
     where r.id = ${rideId}::uuid
       and l.recorded_at >= coalesce(r.accepted_at, r.created_at)
     order by l.recorded_at desc
     limit 1
  `;
  const row = rows[0];
  if (!row) return null;
  return {
    lat: Number(row.lat), lng: Number(row.lng),
    accuracy: row.accuracy_m == null ? null : Number(row.accuracy_m),
    heading: row.heading == null ? null : Number(row.heading),
    speed: row.speed_mps == null ? null : Number(row.speed_mps),
    recordedAt: row.recorded_at,
  };
}

async function handleLocation(req, res) {
  const user = await authenticate(req);
  const body = await readJson(req);
  const lat = Number(body.lat), lng = Number(body.lng);
  const accuracy = body.accuracy == null ? null : Number(body.accuracy);
  const heading = body.heading == null ? null : Number(body.heading);
  const speed = body.speed == null ? null : Number(body.speed);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180 ||
      (accuracy !== null && (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 10000)) ||
      (heading !== null && (!Number.isFinite(heading) || heading < 0 || heading >= 360)) ||
      (speed !== null && (!Number.isFinite(speed) || speed < 0 || speed > 150))) {
    throw Object.assign(new Error("Coordenadas ou metadados GPS inválidos."), { status: 400 });
  }
  const previous = lastPublishByUser.get(user.id) || 0;
  if (Date.now() - previous < 2500) throw Object.assign(new Error("Actualiza a localização no máximo uma vez a cada 2,5 segundos."), { status: 429 });
  const drivers = await sql`
    select id, approval_status, is_available
      from public.mototaxi_drivers
     where user_id = ${user.id}::uuid
     limit 1
  `;
  const driver = drivers[0];
  if (!driver || driver.approval_status !== "aprovado") throw Object.assign(new Error("Perfil de motorista não aprovado."), { status: 403 });
  const active = await sql`
    select id, status from public.mototaxi_ride_requests
     where driver_id = ${driver.id}::uuid
       and status in ('aceite','a_caminho','chegou_passageiro','em_viagem')
     order by accepted_at desc nulls last limit 1
  `;
  if (!driver.is_available && !active[0]) throw Object.assign(new Error("Fica disponível ou inicia uma viagem para transmitir a localização."), { status: 409 });

  const recordedAt = new Date();
  await sql.begin(async (tx) => {
    await tx`
      insert into public.mototaxi_live_locations (driver_id, lat, lng, accuracy_m, heading, speed_mps, recorded_at)
      values (${driver.id}::uuid, ${lat}, ${lng}, ${accuracy}, ${heading}, ${speed}, ${recordedAt})
      on conflict (driver_id) do update set
        lat = excluded.lat, lng = excluded.lng, accuracy_m = excluded.accuracy_m,
        heading = excluded.heading, speed_mps = excluded.speed_mps, recorded_at = excluded.recorded_at
    `;
    await tx`
      update public.mototaxi_drivers
         set lat = ${lat}, lng = ${lng}, location_updated_at = ${recordedAt}
       where id = ${driver.id}::uuid
    `;
  });
  lastPublishByUser.set(user.id, Date.now());

  if (active[0]) {
    const ride = await getRide(active[0].id);
    if (ride) {
      const event = await buildLocationEvent(ride, { lat, lng, accuracy, heading, speed, recordedAt: recordedAt.toISOString() });
      broadcast(ride.id, event);
    }
  }
  json(res, 200, { ok: true, recordedAt: recordedAt.toISOString(), activeRideId: active[0]?.id || null });
}

async function handleTicket(req, res, rideId) {
  const body = await readJson(req);
  const auth = bearer(req);
  let access;
  if (typeof body.passengerToken === "string") {
    access = await authorizeRide(rideId, { passengerToken: body.passengerToken });
    access.passengerToken = body.passengerToken;
  } else if (auth) {
    const user = await authenticate(req);
    access = await authorizeRide(rideId, { userId: user.id });
  } else {
    throw Object.assign(new Error("Sessão ou token de passageiro necessário."), { status: 401 });
  }
  const ticket = await createTicket(rideId, access);
  json(res, 200, { ticket, expiresIn: 60, role: access.role });
}

async function handleLocationRead(req, res, rideId, url) {
  const ticket = url.searchParams.get("ticket") || "";
  const claims = await verifyTicket(ticket, rideId);
  const access = await authorizeRide(rideId, {
    userId: claims.sub && claims.sub !== "passenger-token" ? claims.sub : null,
    passengerToken: typeof claims.passenger_token === "string" ? claims.passenger_token : undefined,
  });
  const location = await latestLocation(rideId);
  if (!location) return json(res, 200, { location: null, stale: true });
  const age = Date.now() - new Date(location.recordedAt).getTime();
  const event = await buildLocationEvent(access.ride, location);
  json(res, 200, { location: event, stale: age > 30000, ageSeconds: Math.max(0, Math.round(age / 1000)) });
}

async function route(req, res) {
  if (cors(req, res)) return;
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (req.method === "GET" && url.pathname === "/health") return json(res, 200, { ok: true, service: "bazar-transport-realtime" });
  if (req.method === "POST" && url.pathname === "/v1/drivers/location") return await handleLocation(req, res);
  const ticketMatch = url.pathname.match(/^\/v1\/rides\/([0-9a-f-]{36})\/ticket$/i);
  if (req.method === "POST" && ticketMatch) return await handleTicket(req, res, ticketMatch[1]);
  const locationMatch = url.pathname.match(/^\/v1\/rides\/([0-9a-f-]{36})\/location$/i);
  if (req.method === "GET" && locationMatch) return await handleLocationRead(req, res, locationMatch[1], url);
  json(res, 404, { error: "Endpoint não encontrado." });
}

const server = http.createServer((req, res) => {
  route(req, res).catch((error) => {
    const status = Number(error?.status) || 500;
    if (status >= 500) console.error("[transport-realtime]", error);
    if (!res.headersSent) json(res, status, { error: status >= 500 ? "Erro interno do serviço de transporte." : error.message });
    else res.destroy();
  });
});

server.on("upgrade", async (req, socket, head) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const match = url.pathname.match(/^\/v1\/rides\/([0-9a-f-]{36})\/live$/i);
    const origin = req.headers.origin;
    if (!match || (origin && !ALLOWED_ORIGINS.has(origin))) throw new Error("Origem ou rota não autorizada.");
    const rideId = match[1];
    const claims = await verifyTicket(url.searchParams.get("ticket") || "", rideId);
    const access = await authorizeRide(rideId, {
      userId: claims.sub && claims.sub !== "passenger-token" ? claims.sub : null,
      passengerToken: typeof claims.passenger_token === "string" ? claims.passenger_token : undefined,
    });
    if (claims.role !== access.role) throw new Error("Participante inválido.");
    wss.handleUpgrade(req, socket, head, (ws) => {
      ws.rideId = rideId;
      ws.role = claims.role;
      if (!rooms.has(rideId)) rooms.set(rideId, new Set());
      rooms.get(rideId).add(ws);
      ws.send(JSON.stringify({ type: "connected", rideId, role: claims.role }));
      latestLocation(rideId).then(async (location) => {
        if (location && ws.readyState === WebSocket.OPEN) {
          const ride = await getRide(rideId);
          if (ride) {
            const age = Date.now() - new Date(location.recordedAt).getTime();
            ws.send(JSON.stringify({
              ...(await buildLocationEvent(ride, location)),
              stale: age > 30000,
              ageSeconds: Math.max(0, Math.round(age / 1000)),
            }));
          }
        }
      }).catch(() => {});
      ws.on("close", () => {
        const room = rooms.get(rideId);
        room?.delete(ws);
        if (room?.size === 0) rooms.delete(rideId);
      });
      ws.on("error", () => ws.terminate());
    });
  } catch {
    socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
    socket.destroy();
  }
});

const housekeeping = setInterval(() => {
  const now = Date.now();
  for (const [key, value] of etaCache) if (now - value.at > 300000) etaCache.delete(key);
  for (const [key, value] of lastPublishByUser) if (now - value > 300000) lastPublishByUser.delete(key);
}, 60000);

const heartbeat = setInterval(() => {
  for (const clients of rooms.values()) {
    for (const ws of clients) {
      if (ws.readyState === WebSocket.OPEN) ws.ping();
    }
  }
}, 25000);

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Bazar transport realtime listening on :${PORT}`);
});

async function shutdown() {
  clearInterval(heartbeat);
  clearInterval(housekeeping);
  for (const clients of rooms.values()) for (const ws of clients) ws.close(1001, "Service restart");
  server.close();
  await sql.end({ timeout: 5 });
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
