import { z } from "zod";
import { customerConfirmationAllowed } from "./whatsapp-order.rules";
import { buyerPrimaryPhoneSchema, buyerAlternatePhoneSchema } from "./buyer-contact";
import { buyerOrderLineInput } from "./buyer-order-input";

// Shared by the website checkout and the mobile app's order operation, so both register orders the same way.
export async function resolveEligibleAffiliateCode(supabaseAdmin: any, rawCode: string | null | undefined): Promise<string | null> {
  const code = String(rawCode ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9-]{6,24}$/.test(code)) return null;

  const { data: affiliate, error } = await (supabaseAdmin as any)
    .from("affiliates")
    .select("id,user_id,code,status,affiliate_type,subscription_expires_at")
    .eq("code", code)
    .eq("status", "active")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!affiliate) return null;
  if (affiliate.affiliate_type === "platform") return affiliate.code;

  let expiresAt = affiliate.subscription_expires_at as string | null;
  if (!expiresAt && affiliate.user_id) {
    const { data: approved, error: approvalError } = await (supabaseAdmin as any)
      .from("notifications")
      .select("metadata")
      .eq("type", "affiliate_subscription_request")
      .contains("metadata", { user_id: affiliate.user_id, status: "approved" })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (approvalError) throw new Error(approvalError.message);
    expiresAt = approved?.metadata?.subscription_expires_at ?? null;
  }

  if (!expiresAt || new Date(expiresAt).getTime() <= Date.now()) return null;
  return affiliate.code;
}

export const cartCheckoutInput = z.object({
  items: z.array(buyerOrderLineInput).min(1).max(30),
  buyerName: z.string().trim().min(2, "Indica o teu nome").max(120),
  buyerPhone: buyerPrimaryPhoneSchema,
  buyerAlternatePhone: buyerAlternatePhoneSchema,
  buyerAddress: z.string().trim().min(3, "Indica a morada de entrega").max(240),
  buyerMunicipality: z.string().trim().min(2).max(120),
  buyerProvince: z.string().trim().min(2).max(80),
  publicLandmarks: z.string().trim().min(3, "Indica pontos de referência públicos").max(240),
  buyerWhatsAppConsent: z.boolean().default(false),
});

export type CartCheckoutData = z.infer<typeof cartCheckoutInput>;

export async function reserveCartForBuyer(data: CartCheckoutData, options: { buyerUserId?: string | null } = {}) {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const uniqueLineKeys = new Set(data.items.map((item) => `${item.productId}:${item.variantId ?? ""}`));
    if (uniqueLineKeys.size !== data.items.length) {
      throw new Error("O carrinho contém opções duplicadas. Actualiza-o e tenta novamente.");
    }

    const eligibleCartItems = await Promise.all(data.items.map(async (item) => ({
      ...item,
      affiliateCode: await resolveEligibleAffiliateCode(supabaseAdmin, item.affiliateCode),
    })));
    const referenceItems = eligibleCartItems.filter((item) => item.paymentMethod === "reference");
    const rpcMethodByProduct = new Map<string, string>();
    if (referenceItems.length) {
      const productIds = referenceItems.map((item) => item.productId);
      const { data: productRows, error: productError } = await (supabaseAdmin as any)
        .from("products").select("id,seller_id").in("id", productIds);
      if (productError) throw new Error(productError.message);
      const sellerIds = [...new Set<string>((productRows ?? []).map((row: any) => String(row.seller_id)))];
      const { data: configuredMethods, error: methodsError } = await (supabaseAdmin as any)
        .from("seller_payment_methods").select("seller_id,method").in("seller_id", sellerIds).order("method");
      if (methodsError) throw new Error("Não foi possível validar a configuração de pagamento das lojas.");
      const methodsBySeller = new Map<string, string[]>();
      for (const row of configuredMethods ?? []) {
        const list = methodsBySeller.get(String(row.seller_id)) ?? [];
        list.push(String(row.method));
        methodsBySeller.set(String(row.seller_id), list);
      }
      for (const item of referenceItems) {
        const sellerId = String((productRows ?? []).find((row: any) => String(row.id) === item.productId)?.seller_id ?? "");
        const fallback = methodsBySeller.get(sellerId)?.[0];
        if (!fallback) throw new Error("Uma das lojas ainda não tem um método de pagamento configurado para registar a encomenda.");
        rpcMethodByProduct.set(item.productId, fallback);
      }
    }
    const cartRpcArgs = {
      _items: eligibleCartItems.map((item) => ({
        productId: item.productId,
        variantId: item.variantId ?? null,
        quantity: item.quantity,
        paymentMethod: item.paymentMethod === "reference" ? rpcMethodByProduct.get(item.productId) : item.paymentMethod,
        affiliateCode: item.affiliateCode,
      })),
      _buyer_name: data.buyerName,
      _buyer_phone: data.buyerPhone,
      _buyer_alternate_phone: data.buyerAlternatePhone,
      _buyer_address: data.buyerAddress,
      _public_landmarks: data.publicLandmarks,
      _buyer_municipality: data.buyerMunicipality,
      _buyer_province: data.buyerProvince,
    };
    let { data: reservations, error } = await (supabaseAdmin as any).rpc("reserve_product_cart_variants_with_contacts", cartRpcArgs);
    const missingVariantRpc = error && (error.code === "PGRST202" || error.code === "42883" || /reserve_product_cart_variants_with_contacts|function .* does not exist/i.test(error.message ?? ""));
    if (missingVariantRpc && !eligibleCartItems.some((item) => item.variantId)) {
      const legacyItems = eligibleCartItems.map(({ variantId, ...item }) => item);
      ({ data: reservations, error } = await (supabaseAdmin as any).rpc("reserve_product_cart_with_contacts", { ...cartRpcArgs, _items: legacyItems }));
    }
    if (error) throw new Error(error.message || "Não foi possível finalizar o carrinho.");
    if (!Array.isArray(reservations) || reservations.length !== data.items.length) {
      throw new Error("O sistema não confirmou todos os pedidos do carrinho.");
    }

    const reservationIds = reservations.map((row: any) => String(row.reservation_id));
    const referenceReservationIds = reservations
      .filter((row: any, index: number) => eligibleCartItems[index]?.paymentMethod === "reference")
      .map((row: any) => String(row.reservation_id));
    if (referenceReservationIds.length) {
      const { error: referenceUpdateError } = await (supabaseAdmin as any)
        .from("product_reservations")
        .update({ payment_method: "reference", payment_status: "awaiting_payment" })
        .in("id", referenceReservationIds);
      if (referenceUpdateError) {
        await (supabaseAdmin as any).from("product_reservations")
          .update({ status: "cancelled" }).in("id", referenceReservationIds);
        throw new Error("Não foi possível activar o pagamento antecipado. A reserva foi cancelada; tenta novamente.");
      }
    }
    if (options.buyerUserId) {
      // The app requires an account to order, so the buyer can list these orders later.
      const { error: ownerError } = await (supabaseAdmin as any)
        .from("product_reservations")
        .update({ buyer_user_id: options.buyerUserId })
        .in("id", reservationIds);
      if (ownerError) console.error("Não foi possível ligar a encomenda à conta do comprador:", ownerError.message);
    }
    const { data: trackingRows, error: trackingError } = await (supabaseAdmin as any)
      .from("product_reservations")
      .select("id,tracking_code")
      .in("id", reservationIds);
    if (trackingError) console.error("Não foi possível obter os códigos de acompanhamento:", trackingError.message);

    const trackingCodes = new Map<string, string>((trackingRows ?? []).map((row: any) => [String(row.id), String(row.tracking_code)]));

    const sellerIds = [...new Set<string>(reservations.map((row: any) => row.seller_id).filter(Boolean))];
    const { data: sellers } = sellerIds.length
      ? await supabaseAdmin.from("sellers").select("id,phone,store_name,full_name").in("id", sellerIds)
      : { data: [] as any[] };
    const sellerPhones = new Map((sellers ?? []).map((seller: any) => [seller.id, seller.phone || ""]));

    let whatsappSent = 0;
    for (const row of reservations as any[]) {
      try {
        const { pushEvents } = await import("@/lib/push.server");
        await pushEvents.newOrderToSeller(row.seller_id, row.product_name || "Produto", Number(row.quantity || 1));

        const { sendWhatsAppOrderNotification } = await import("@/lib/whatsapp.server");
        const whatsappResult = await sendWhatsAppOrderNotification({
          recipientPhone: row.contact_phone || sellerPhones.get(row.seller_id) || "",
          productName: row.product_name || "Produto",
          buyerName: data.buyerName,
          buyerPhone: data.buyerPhone,
          quantity: Number(row.quantity || 1),
          totalKz: Number(row.unit_price || 0) * Number(row.quantity || 1) + Number(row.delivery_fee || 0),
          buyerAddress: data.buyerAddress,
          publicLandmarks: data.publicLandmarks,
          paymentMethod: row.payment_method,
          reservationId: String(row.reservation_id),
          trackingCode: trackingCodes.get(String(row.reservation_id)) || "",
        });
        if (whatsappResult.sent) whatsappSent += 1;
        else if (whatsappResult.reason) console.warn(whatsappResult.reason);
      } catch (notificationError) {
        // Notification failures never undo a successfully registered order.
        console.error("Cart order notification failed:", notificationError);
      }
    }

    let buyerWhatsAppSent = 0;
    if (data.buyerWhatsAppConsent) {
      const bySeller = new Map<string, any[]>();
      for (const row of reservations as any[]) {
        const current = bySeller.get(row.seller_id) ?? [];
        current.push(row);
        bySeller.set(row.seller_id, current);
      }
      for (const [sellerId, sellerRows] of bySeller) {
        try {
          const first = sellerRows[0];
          if (!first || !customerConfirmationAllowed(data.buyerWhatsAppConsent, String(first.reservation_id))) continue;
          const seller = (sellers ?? []).find((entry: any) => entry.id === sellerId);
          const itemsSummary = sellerRows.map((row: any) => `${Number(row.quantity || 1)} x ${row.product_name || "Produto"}`).join("; ");
          const totalKz = sellerRows.reduce((sum: number, row: any) => sum + Number(row.unit_price || 0) * Number(row.quantity || 1) + Number(row.delivery_fee || 0), 0);
          const { sendWhatsAppBuyerConfirmation } = await import("@/lib/whatsapp.server");
          const result = await sendWhatsAppBuyerConfirmation({
            consent: data.buyerWhatsAppConsent,
            recipientPhone: data.buyerPhone,
            buyerName: data.buyerName,
            itemsSummary,
            totalKz,
            sellerName: seller?.store_name || seller?.full_name || "Vendedor",
            buyerAddress: data.buyerAddress,
            reservationId: String(first.reservation_id),
            trackingCodes: sellerRows.map((row: any) => trackingCodes.get(String(row.reservation_id)) || "").filter(Boolean),
          });
          if (result.sent) buyerWhatsAppSent += 1;
          else if (result.reason) console.warn(result.reason);
        } catch (notificationError) {
          console.error("Buyer WhatsApp confirmation failed:", notificationError);
        }
      }
    }

    return {
      reservations: reservations.map((row: any, index: number) => ({
        id: String(row.reservation_id),
        trackingCode: trackingCodes.get(String(row.reservation_id)) || "",
        productName: String(row.product_name || "Produto"),
        quantity: Number(row.quantity || 1),
        sellerId: String(row.seller_id),
        expiresAt: String(row.expires_at),
        unitPrice: Number(row.unit_price || 0),
        deliveryFee: Number(row.delivery_fee || 0),
        paymentMethod: eligibleCartItems[index]?.paymentMethod ?? "keche",
      })),
      whatsappSent,
      buyerWhatsAppSent,
    };
  }
