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
        if (!(await verifyStripeSignature(rawBody, request.headers.get("stripe-signature"), webhookSecret))) {
          return new Response("Assinatura inválida", { status: 401 });
        }

        let event: { id?: string; type: string; data: { object: { id?: string } } };
        try {
          event = JSON.parse(rawBody);
        } catch {
          return new Response("JSON inválido", { status: 400 });
        }

        const sessionId = event.data.object.id;
        if (!sessionId) return new Response("ok");

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        // Stripe retries events. Keep processing idempotent through the database
        // finalization function: once a checkout session is no longer pending,
        // repeated events become no-ops.
        if (event.type === "checkout.session.completed") {
          const { data: finalization, error } = await (supabaseAdmin as any).rpc("finalize_stripe_checkout", {
            _stripe_session_id: sessionId,
          });
          if (error) {
            console.error("Stripe checkout finalization failed:", error);
            return new Response("Falha ao finalizar pagamento", { status: 500 });
          }

          const finalized = Array.isArray(finalization) ? finalization[0] : finalization;
          if (finalized?.status === "paid" && finalized?.reservation_id) {
            try {
              const { data: checkout } = await supabaseAdmin
                .from("stripe_checkout_sessions")
                .select("product_id,seller_id,buyer_name,buyer_phone,buyer_address,public_landmarks,quantity,unit_price_kz")
                .eq("stripe_session_id", sessionId)
                .maybeSingle();

              if (checkout) {
                const [{ data: product }, { data: seller }] = await Promise.all([
                  supabaseAdmin.from("products").select("name,price,contact_phone").eq("id", checkout.product_id).maybeSingle(),
                  supabaseAdmin.from("sellers").select("phone").eq("id", checkout.seller_id).maybeSingle(),
                ]);

                const { sendWhatsAppOrderNotification } = await import("@/lib/whatsapp.server");
                await sendWhatsAppOrderNotification({
                  recipientPhone: product?.contact_phone || seller?.phone || "",
                  productName: product?.name || "Produto",
                  buyerName: checkout.buyer_name,
                  buyerPhone: checkout.buyer_phone,
                  quantity: Number(checkout.quantity),
                  totalKz: Number(checkout.unit_price_kz) * Number(checkout.quantity),
                  buyerAddress: checkout.buyer_address,
                  publicLandmarks: checkout.public_landmarks,
                  paymentMethod: "stripe",
                  reservationId: String(finalized.reservation_id),
                  onlinePaymentConfirmed: true,
                });
              }
            } catch (whatsappError) {
              // Payment/order finalization must not fail because Meta is unavailable.
              console.error("Automatic WhatsApp notification after Stripe payment failed:", whatsappError);
            }
          }
        } else if (event.type === "checkout.session.expired" || event.type === "checkout.session.async_payment_failed") {
          await supabaseAdmin
            .from("stripe_checkout_sessions")
            .update({ status: event.type === "checkout.session.expired" ? "expired" : "failed" })
            .eq("stripe_session_id", sessionId)
            .eq("status", "pending");
        }

        return new Response("ok");
      },
    },
  },
});
