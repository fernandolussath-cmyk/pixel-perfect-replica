import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const inputSchema = z.object({
  productId: z.string().uuid(),
  buyerName: z.string().min(2).max(120),
  buyerPhone: z.string().min(6).max(40),
  buyerAddress: z.string().trim().min(3).max(240),
  publicLandmarks: z.string().trim().min(3).max(240),
  quantity: z.number().int().min(1).max(99),
});

// Approximate display conversion for international card payments.
// Stripe does not support AOA, so the charge is made in USD.
const KZ_PER_USD = 912;

export const createStripeCheckout = createServerFn({ method: "POST" })
  .inputValidator((data) => inputSchema.parse(data))
  .handler(async ({ data }) => {
    // Stripe is disabled as the buyer-facing online payment for Bazar do Bié.
    if (process.env["STRIPE_CHECKOUT_ENABLED"] !== "true") {
      throw new Error("O pagamento online com Stripe está desativado.");
    }
    const secretKey = process.env["STRIPE_SECRET_KEY"] || process.env["STRIPE_TEST_API_KEY"];
    if (!secretKey) throw new Error("Pagamento online ainda não está configurado.");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: product, error } = await supabaseAdmin
      .from("products")
      .select("id, name, price, quantity, status, seller_id")
      .eq("id", data.productId)
      .maybeSingle();
    if (error || !product) throw new Error("Produto não encontrado.");
    if (product.status !== "aprovado") throw new Error("Este produto não está disponível para compra online.");
    if (product.quantity < data.quantity) throw new Error("Quantidade indisponível.");

    const totalKz = Number(product.price) * data.quantity;
    const unitAmountUsdCents = Math.max(50, Math.round((totalKz / KZ_PER_USD) * 100));

    const origin = process.env["SITE_URL"] || "https://bazardo-bieang.lovable.app";

    const body = new URLSearchParams({
      mode: "payment",
      success_url: `${origin}/pagamento/sucesso?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/produto/${product.id}`,
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": String(unitAmountUsdCents),
      "line_items[0][price_data][product_data][name]": `${product.name} (${data.quantity} un.) — Bazar do Bié`,
      "metadata[product_id]": product.id,
      "metadata[seller_id]": product.seller_id,
      "metadata[buyer_name]": data.buyerName,
      "metadata[buyer_phone]": data.buyerPhone,
      "metadata[buyer_address]": data.buyerAddress,
      "metadata[public_landmarks]": data.publicLandmarks,
      "metadata[quantity]": String(data.quantity),
    });

    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
    });
    const session = (await res.json()) as { id?: string; url?: string; error?: { message?: string } };
    if (!res.ok || !session.id || !session.url) {
      throw new Error(session.error?.message || "Não foi possível criar o pagamento no Stripe.");
    }

    const { error: insertError } = await supabaseAdmin.from("stripe_checkout_sessions").insert({
      stripe_session_id: session.id,
      product_id: product.id,
      seller_id: product.seller_id,
      buyer_name: data.buyerName,
      buyer_phone: data.buyerPhone,
      buyer_address: data.buyerAddress,
      public_landmarks: data.publicLandmarks,
      quantity: data.quantity,
      unit_price_kz: Number(product.price),
      amount_total: unitAmountUsdCents / 100,
      currency: "usd",
      status: "pending",
    });
    if (insertError) throw new Error("Não foi possível registar o pagamento.");

    return { url: session.url };
  });

// Public, read-only: the buyer only learns the status of the session id they hold.
export const getCheckoutStatus = createServerFn({ method: "GET" })
  .inputValidator((data) => z.object({ sessionId: z.string().min(10).max(255).startsWith("cs_") }).parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("stripe_checkout_sessions")
      .select("status, quantity, unit_price_kz, paid_at")
      .eq("stripe_session_id", data.sessionId)
      .maybeSingle();
    if (!row) return { status: "not_found" as const };
    return {
      status: row.status as string,
      totalKz: Number(row.unit_price_kz) * Number(row.quantity),
      paidAt: row.paid_at,
    };
  });
