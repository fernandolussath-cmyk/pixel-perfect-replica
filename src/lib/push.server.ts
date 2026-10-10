// Server-only Web Push sender. Never import from client code.
import { buildPushHTTPRequest } from "@pushforge/builder";

export type PushType =
  | "chat"
  | "pedido"
  | "mototaxi_pedido"
  | "mototaxi_resposta"
  | "aprovacao"
  | "admin"
  | "teste";

export type PushPayload = {
  title: string;
  body: string;
  url?: string;
  type: PushType;
  tag?: string;
};

const ADMIN_CONTACT = "mailto:fernandolussath@gmail.com";

/** Sends a push to every enabled device of the given users. Never throws. */
export async function sendPushToUsers(userIds: Array<string | null | undefined>, payload: PushPayload) {
  const ids = [...new Set(userIds.filter((v): v is string => !!v))];
  const result = { sent: 0, failed: 0, removed: 0 };
  if (!ids.length) return result;
  const privateJWK = process.env["VAPID_PRIVATE_JWK"];
  if (!privateJWK) {
    console.warn("[push] VAPID_PRIVATE_JWK não configurado — push ignorado.");
    return result;
  }
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: subs, error } = await supabaseAdmin
      .from("push_subscriptions")
      .select("id,endpoint,p256dh,auth")
      .in("user_id", ids)
      .eq("enabled", true);
    if (error) throw error;
    const dead: string[] = [];
    await Promise.all(
      (subs ?? []).map(async (s) => {
        try {
          const req = await buildPushHTTPRequest({
            privateJWK,
            subscription: { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            message: {
              payload: { ...payload, url: payload.url ?? "/" },
              adminContact: ADMIN_CONTACT,
              options: { ttl: 86400, urgency: payload.type === "mototaxi_pedido" ? "high" : "normal" },
            },
          });
          const res = await fetch(req.endpoint, { method: "POST", headers: req.headers, body: req.body });
          if (res.status === 404 || res.status === 410) dead.push(s.id);
          else if (res.ok) result.sent++;
          else {
            result.failed++;
            console.warn("[push] falhou", res.status, await res.text().catch(() => ""));
          }
        } catch (e) {
          result.failed++;
          console.warn("[push] erro", e);
        }
      }),
    );
    if (dead.length) {
      await supabaseAdmin.from("push_subscriptions").delete().in("id", dead);
      result.removed = dead.length;
    }
  } catch (e) {
    console.error("[push] envio falhou", e);
  }
  return result;
}

export async function getAdminUserIds(): Promise<string[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("user_roles").select("user_id").eq("role", "admin");
  return (data ?? []).map((r) => r.user_id);
}

export async function sendPushToAdmins(payload: PushPayload) {
  try {
    return await sendPushToUsers(await getAdminUserIds(), payload);
  } catch (e) {
    console.error("[push] admins", e);
    return { sent: 0, failed: 0, removed: 0 };
  }
}

export async function sellerUserId(sellerId: string | null | undefined) {
  if (!sellerId) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("sellers").select("user_id").eq("id", sellerId).maybeSingle();
  return data?.user_id ?? null;
}

// ---- Reusable event helpers (all non-throwing) ----
const safe = async (fn: () => Promise<unknown>) => {
  try { await fn(); } catch (e) { console.error("[push] evento", e); }
};

export const pushEvents = {
  newOrderToSeller: (sellerId: string, productName: string, qty: number) =>
    safe(async () => {
      await sendPushToUsers([await sellerUserId(sellerId)], {
        type: "pedido",
        title: "Novo pedido de compra",
        body: `${qty} unidade(s) de ${productName} — confirma no teu painel.`,
        url: "/painel",
      });
      await sendPushToAdmins({ type: "admin", title: "Novo pedido no Bazar", body: `${qty}× ${productName}`, url: "/admin" });
    }),
  chatMessage: (recipientUserId: string, senderName: string, preview: string, conversationId: string) =>
    safe(() =>
      sendPushToUsers([recipientUserId], {
        type: "chat",
        title: `Nova mensagem de ${senderName}`,
        body: preview.slice(0, 120),
        url: "/mensagens",
        tag: "chat-" + conversationId,
      }),
    ),
  rideRequestToDriver: (driverUserId: string | null, passengerName: string, destination: string, requestId: string) =>
    safe(() =>
      sendPushToUsers([driverUserId], {
        type: "mototaxi_pedido",
        title: "Nova solicitação de corrida",
        body: `${passengerName} quer ir para ${destination}. Responde rapidamente.`,
        url: "/mototaxi-motorista",
        tag: `mototaxi-pedido-${requestId}`,
      }),
    ),
  rideResponseToPassenger: (passengerUserId: string | null, accepted: boolean) =>
    safe(() =>
      sendPushToUsers([passengerUserId], {
        type: "mototaxi_resposta",
        title: accepted ? "O motoqueiro aceitou!" : "Pedido recusado",
        body: accepted ? "Abre o Bazar do Bié para ver os dados e ligar." : "Escolhe outro motoqueiro disponível.",
        url: "/mototaxi",
      }),
    ),
  approval: (userId: string | null, what: string, status: string) =>
    safe(() =>
      sendPushToUsers([userId], {
        type: "aprovacao",
        title: status === "aprovado" ? `${what} aprovado` : `${what}: ${status}`,
        body: status === "aprovado" ? "Já está visível no Bazar do Bié." : "Abre o teu painel para ver os detalhes.",
        url: what === "Perfil de motoqueiro" ? "/mototaxi-motorista" : "/painel",
      }),
    ),
};
