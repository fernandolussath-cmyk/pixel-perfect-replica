import { supabase } from "@/integrations/supabase/client";

type LiveCoordinates = {
  lat: number;
  lng: number;
  accuracy?: number | null;
  heading?: number | null;
  speed?: number | null;
};

export type RideLiveEvent = {
  type: "location" | "connected";
  rideId: string;
  role?: "driver" | "passenger";
  status?: string;
  lat?: number;
  lng?: number;
  accuracy?: number | null;
  heading?: number | null;
  speed?: number | null;
  etaSeconds?: number | null;
  distanceMeters?: number | null;
  etaSource?: string;
  recordedAt?: string;
  stale?: boolean;
  ageSeconds?: number;
  sentAt?: string;
};

function serviceBaseUrl() {
  const value = String(import.meta.env["VITE_TRANSPORT_REALTIME_URL"] ?? "").trim().replace(/\/$/, "");
  if (!value) throw new Error("O serviço de rastreamento ainda não está configurado.");
  return value;
}

async function currentAccessToken() {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const token = data.session?.access_token;
  if (!token) throw new Error("Inicia sessão novamente para utilizar o rastreamento.");
  return token;
}

export async function publishDriverLiveLocation(position: LiveCoordinates) {
  const token = await currentAccessToken();
  const response = await fetch(`${serviceBaseUrl()}/v1/drivers/location`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(position),
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({})) as { error?: string; ok?: boolean };
  if (!response.ok) throw new Error(payload.error || "Não foi possível enviar a localização.");
  return payload;
}

export async function subscribeToRideLive(input: {
  rideId: string;
  passengerToken?: string;
  onEvent: (event: RideLiveEvent) => void;
  onError?: (error: Error) => void;
}) {
  const base = serviceBaseUrl();
  const session = await supabase.auth.getSession();
  const accessToken = session.data.session?.access_token;
  const response = await fetch(`${base}/v1/rides/${encodeURIComponent(input.rideId)}/ticket`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(input.passengerToken ? { passengerToken: input.passengerToken } : {}),
    cache: "no-store",
  });
  const payload = await response.json().catch(() => ({})) as { ticket?: string; error?: string };
  if (!response.ok || !payload.ticket) throw new Error(payload.error || "Não foi possível iniciar o acompanhamento.");
  const socketUrl = new URL(`${base}/v1/rides/${encodeURIComponent(input.rideId)}/live`);
  socketUrl.protocol = socketUrl.protocol === "https:" ? "wss:" : "ws:";
  socketUrl.searchParams.set("ticket", payload.ticket);
  const socket = new WebSocket(socketUrl);
  socket.onmessage = (message) => {
    try { input.onEvent(JSON.parse(String(message.data)) as RideLiveEvent); }
    catch { input.onError?.(new Error("Foi recebida uma actualização de localização inválida.")); }
  };
  socket.onerror = () => input.onError?.(new Error("A ligação de rastreamento foi interrompida."));
  return () => socket.close(1000, "Acompanhamento terminado");
}

export async function readRideLiveLocation(rideId: string, passengerToken?: string) {
  const base = serviceBaseUrl();
  const session = await supabase.auth.getSession();
  const accessToken = session.data.session?.access_token;
  const ticketResponse = await fetch(`${base}/v1/rides/${encodeURIComponent(rideId)}/ticket`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(passengerToken ? { passengerToken } : {}),
    cache: "no-store",
  });
  const ticketData = await ticketResponse.json().catch(() => ({})) as { ticket?: string; error?: string };
  if (!ticketResponse.ok || !ticketData.ticket) throw new Error(ticketData.error || "Não foi possível consultar a localização.");
  const response = await fetch(`${base}/v1/rides/${encodeURIComponent(rideId)}/location?ticket=${encodeURIComponent(ticketData.ticket)}`, { cache: "no-store" });
  const result = await response.json().catch(() => ({})) as { location?: RideLiveEvent | null; stale?: boolean };
  if (!response.ok) throw new Error("Não foi possível consultar a localização.");
  return result;
}
