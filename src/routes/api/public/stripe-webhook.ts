import { createFileRoute } from "@tanstack/react-router";

async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function verifyStripeSignature(rawBody: string, header: string | null, secret: string): Promise<boolean> {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(",").map((p) => {
      const idx = p.indexOf("=");
      return [p.slice(0, idx), p.slice(idx + 1)];
    }),
  );
  const timestamp = parts["t"];
  const signature = parts["v1"];
  if (!timestamp || !signature) return false;
  // Reject events older than 5 minutes (replay protection)
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const expected = await hmacSha256Hex(secret, `${timestamp}.${rawBody}`);
  return timingSafeEqual(expected, signature);
}

export const Route = createFileRoute("/api/public/stripe-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const webhookSecret = process.env["STRIPE_WEBHOOK_SECRET"];
        if (!webhookSecret) return new Response("Webhook não configurado", { status: 500 });

        const rawBody = await request.text();
        const valid = await verifyStripeSignature(rawBody, request.headers.get("stripe-signature"), webhookSecret);
        if (!valid) return new Response("Assinatura inválida", { status: 401 });

        const event = JSON.parse(rawBody) as {
          type: string;
          data: { object: { id?: string; metadata?: Record<string, string> } };
        };
        const sessionId = event.data.object.id;
        if (!sessionId) return new Response("ok");

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        if (event.type === "checkout.session.completed") {
          const { data: row } = await supabaseAdmin
            .from("stripe_checkout_sessions")
            .select("id, product_id, seller_id, buyer_name, quantity, status")
            .eq("stripe_session_id", sessionId)
            .maybeSingle();

          if (row && row.status === "pending") {
            await supabaseAdmin
              .from("stripe_checkout_sessions")
              .update({ status: "paid", paid_at: new Date().toISOString() })
              .eq("id", row.id);

            await supabaseAdmin.from("notifications").insert({
              type: "pagamento_stripe",
              message: `Pagamento online recebido via Stripe: ${row.buyer_name} pagou por ${row.quantity} unidade(s). Confirma com o comprador e combina a entrega.`,
              seller_id: row.seller_id,
              product_id: row.product_id,
            });
          }
        } else if (event.type === "checkout.session.expired") {
          await supabaseAdmin
            .from("stripe_checkout_sessions")
            .update({ status: "expired" })
            .eq("stripe_session_id", sessionId)
            .eq("status", "pending");
        }

        return new Response("ok");
      },
    },
  },
});
