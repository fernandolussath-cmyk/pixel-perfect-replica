import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";

const productInput = z.object({
  name: z.string().trim().min(2, "Indique o nome do produto").max(120),
  categoryId: z.string().uuid().nullable(),
  description: z.string().trim().max(2000).default(""),
  price: z.number().nonnegative().max(1_000_000_000),
  quantity: z.number().int().min(0).max(100000),
  location: z.string().trim().min(2).max(120),
  deliveryLocation: z.string().trim().min(5, "Indique um local público de entrega").max(240),
  contactPhone: z.string().trim().min(6).max(40),
  condition: z.enum(["novo", "usado"]),
  imagePaths: z.array(z.string().trim().min(1).max(300)).max(8).default([]),
});

async function getSellerContext(supabase: any, userId: string) {
  const { data: seller, error } = await supabase
    .from("sellers")
    .select("id, full_name, store_name, can_publish, account_status")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!seller) throw new Error("Conta de vendedor não encontrada.");
  return seller;
}

export const createProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => productInput.parse(data))
  .handler(async ({ data, context }) => {
    const seller = await getSellerContext(context.supabase, context.userId);
    if (!seller.can_publish) {
      throw new Error(
        "A tua conta está temporariamente impedida de publicar. Contacta o administrador para regularizar a situação.",
      );
    }

    // Preserve the original server-side write path. The seller is authenticated
    // above and ownership/can_publish are checked before privileged writes.
    // This avoids breaking submissions when authenticated INSERT policies differ
    // between the Lovable preview and the published environment.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: product, error } = await supabaseAdmin
      .from("products")
      .insert({
        seller_id: seller.id,
        category_id: data.categoryId,
        name: data.name,
        description: data.description,
        price: data.price,
        quantity: data.quantity,
        location: data.location,
        contact_phone: data.contactPhone,
        condition: data.condition,
        status: "pendente",
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message || "Não foi possível guardar o produto.");

    if (data.imagePaths.length > 0) {
      const rows = data.imagePaths.map((url, i) => ({ product_id: product.id, url, position: i }));
      const { error: imgError } = await supabaseAdmin.from("product_images").insert(rows);
      if (imgError) {
        // Keep the listing and surface the exact image-storage error; don't
        // silently delete a product if the second write fails.
        throw new Error(imgError.message || "Não foi possível guardar as fotografias.");
      }
    }

    await supabaseAdmin.from("notifications").insert({
      type: "produto_para_aprovacao",
      message: `Novo produto para aprovação: ${data.name} (${seller.store_name ?? seller.full_name})`,
      metadata: { product_id: product.id, seller_id: seller.id },
    });

    return { id: product.id as string };
  });

const serviceInput = z.object({
  title: z.string().trim().min(2, "Indica o nome do serviço").max(120),
  category: z.string().trim().min(2).max(100),
  description: z.string().trim().min(10, "A descrição deve ter pelo menos 10 caracteres.").max(3000),
  priceFrom: z.number().nonnegative().max(1_000_000_000).nullable(),
  pricingDetails: z.string().trim().max(500).default(""),
  municipality: z.string().trim().min(2).max(120),
  contactPhone: z.string().trim().min(6).max(40),
  travelMode: z.enum(["desloca", "recebe_clientes", "ambos"]),
  portfolioUrls: z.array(z.string().trim().min(1).max(500)).max(8).default([]),
  isAvailable: z.boolean().default(true),
  availabilityNote: z.string().trim().max(500).default(""),
  workingDays: z.array(z.string().trim().min(2).max(40)).max(7).default([]),
  workingHours: z.string().trim().max(100).default(""),
  serviceArea: z.string().trim().max(240).default(""),
  contactEmail: z.string().trim().max(160).default(""),
});

export const createService = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => serviceInput.parse(data))
  .handler(async ({ data, context }) => {
    const seller = await getSellerContext(context.supabase, context.userId);
    if (!seller.can_publish) {
      throw new Error("A tua conta está temporariamente impedida de publicar. Contacta o administrador.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: service, error } = await (supabaseAdmin as any)
      .from("services")
      .insert({
        seller_id: seller.id,
        title: data.title,
        category: data.category,
        description: data.description,
        price_from: data.priceFrom,
        pricing_details: data.pricingDetails,
        municipality: data.municipality,
        contact_phone: data.contactPhone,
        travel_mode: data.travelMode,
        portfolio_urls: data.portfolioUrls,
        is_available: data.isAvailable,
        availability_note: data.availabilityNote,
        working_days: data.workingDays,
        working_hours: data.workingHours,
        service_area: data.serviceArea,
        contact_email: data.contactEmail,
        status: "pendente",
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message || "Não foi possível guardar o serviço.");
    await supabaseAdmin.from("notifications").insert({
      type: "servico_para_aprovacao",
      message: `Novo serviço para aprovação: ${data.title} (${seller.store_name ?? seller.full_name})`,
      metadata: { service_id: service.id, seller_id: seller.id },
    });
    return { id: service.id as string };
  });

export const markProductSold = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        productId: z.string().uuid(),
        amount: z.number().positive().max(1_000_000_000),
        buyerName: z.string().trim().max(120).optional().default(""),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const seller = await getSellerContext(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: product, error } = await supabaseAdmin
      .from("products")
      .select("id, name, seller_id, status, sold_count")
      .eq("id", data.productId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!product || product.seller_id !== seller.id) throw new Error("Produto não encontrado.");
    if (!["aprovado", "reservado"].includes(product.status)) throw new Error("Só é possível registar a venda de um produto disponível ou reservado.");

    const { data: sale, error: saleError } = await supabaseAdmin
      .from("sales")
      .insert({
        product_id: product.id,
        seller_id: seller.id,
        buyer_name: data.buyerName || null,
        amount: data.amount,
      })
      .select("id")
      .single();
    if (saleError) throw new Error(saleError.message);

    const commissionAmount = Math.round(data.amount * 0.05 * 100) / 100;
    const { error: commError } = await supabaseAdmin.from("commissions").insert({
      sale_id: sale.id,
      seller_id: seller.id,
      percent: 5,
      amount: commissionAmount,
      status: "pendente",
    });
    if (commError) throw new Error(commError.message);

    await supabaseAdmin
      .from("products")
      .update({ status: "vendido", sold_count: (product.sold_count ?? 0) + 1, updated_at: new Date().toISOString() })
      .eq("id", product.id);
    await supabaseAdmin
      .from("product_reservations")
      .update({ status: "confirmed", resolved_at: new Date().toISOString() })
      .eq("product_id", product.id)
      .eq("status", "active");

    await supabaseAdmin.from("notifications").insert([
      {
        type: "produto_vendido",
        message: `Produto vendido: ${product.name} por ${data.amount} Kz (${seller.store_name ?? seller.full_name})`,
        metadata: { product_id: product.id, sale_id: sale.id, amount: data.amount },
      },
      {
        type: "comissao_pendente",
        message: `Comissão pendente de ${commissionAmount} Kz — ${seller.store_name ?? seller.full_name}`,
        metadata: { sale_id: sale.id, amount: commissionAmount },
      },
    ]);

    return { saleId: sale.id as string, commissionAmount };
  });



export const updateProductDeliveryDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({
      productId: z.string().uuid(),
      deliveryLocation: z.string().trim().min(5, "Indica um local público concreto").max(240),
    }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const seller = await getSellerContext(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: product, error: productError } = await supabaseAdmin
      .from("products")
      .select("id, seller_id, status")
      .eq("id", data.productId)
      .maybeSingle();
    if (productError) throw new Error(productError.message);
    if (!product || product.seller_id !== seller.id) throw new Error("Produto não encontrado.");
    if (!["aprovado", "pendente"].includes(product.status)) {
      throw new Error("Só podes atualizar o local de entrega de produtos aprovados ou pendentes.");
    }
    throw new Error("O armazenamento do local de entrega não está disponível na estrutura atual da base de dados.");
  });

export const getPublicProductDetail = createServerFn({ method: "GET" })
  .inputValidator((data: unknown) => z.object({ productId: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: product, error } = await supabaseAdmin
      .from("products")
      .select("id, seller_id, category_id, name, description, price, quantity, location, contact_phone, condition, status, sold_count, created_at, is_demo")
      .eq("id", data.productId)
      .in("status", ["aprovado", "reservado"])
      .maybeSingle();
    if (error) throw new Error(error.message || "Não foi possível carregar o produto.");
    if (!product) return null;

    const [imagesResult, sellerResult, categoryResult] = await Promise.all([
      supabaseAdmin.from("product_images").select("url, position").eq("product_id", product.id).order("position"),
      supabaseAdmin.from("sellers").select("id, full_name, store_name, municipality, phone").eq("id", product.seller_id).maybeSingle(),
      product.category_id
        ? supabaseAdmin.from("categories").select("name, slug").eq("id", product.category_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    if (imagesResult.error) throw new Error(imagesResult.error.message);
    if (sellerResult.error) throw new Error(sellerResult.error.message);
    if (categoryResult.error) throw new Error(categoryResult.error.message);

    // Payment settings are optional for displaying a public listing. Read the
    // canonical payment_methods column separately so a lagging database schema
    // cannot make the entire product detail page fail.
    let paymentMethods: string[] = [];
    if (sellerResult.data) {
      const { data: paymentSettings, error: paymentSettingsError } = await supabaseAdmin
        .from("sellers")
        .select("payment_methods")
        .eq("id", product.seller_id)
        .maybeSingle();
      if (paymentSettingsError) {
        const missingOptionalColumn =
          paymentSettingsError.code === "42703" ||
          paymentSettingsError.code === "PGRST204" ||
          paymentSettingsError.message?.includes("payment_methods");
        if (!missingOptionalColumn) throw new Error(paymentSettingsError.message);
      } else if (Array.isArray(paymentSettings?.payment_methods)) {
        paymentMethods = paymentSettings.payment_methods.filter((method: unknown): method is string => typeof method === "string");
      }
    }

    return {
      ...product,
      product_images: imagesResult.data ?? [],
      sellers: sellerResult.data ? {
        id: sellerResult.data.id,
        full_name: sellerResult.data.full_name,
        store_name: sellerResult.data.store_name,
        municipality: sellerResult.data.municipality,
        phone: sellerResult.data.phone,
        payment_methods: paymentMethods,
      } : null,
      categories: categoryResult.data,
    };
  });

export const reserveProduct = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z.object({
      productId: z.string().uuid(),
      buyerName: z.string().trim().min(2, "Indica o teu nome").max(120),
      buyerPhone: z.string().trim().min(6, "Indica um telefone válido").max(40),
      buyerAddress: z.string().trim().min(3, "Indica a morada de entrega").max(240),
      publicLandmarks: z.string().trim().min(3, "Indica pontos de referência públicos").max(240),
      paymentMethod: z.enum(["keche", "iban", "express"]),
    }).parse(data),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: reservation, error } = await (supabaseAdmin as any).rpc("reserve_product", {
      _product_id: data.productId,
      _buyer_name: data.buyerName,
      _buyer_phone: data.buyerPhone,
      _buyer_address: data.buyerAddress,
      _public_landmarks: data.publicLandmarks,
      _payment_method: data.paymentMethod,
    });
    if (error) {
      if (error.message?.includes("já não está disponível")) {
        throw new Error("Este produto já não está disponível. Atualiza a página para ver o estado atual.");
      }
      throw new Error(error.message || "Não foi possível reservar o produto.");
    }
    const result = Array.isArray(reservation) ? reservation[0] : reservation;
    if (!result?.reservation_id || !result?.expires_at) {
      throw new Error("A reserva não foi confirmada pelo sistema.");
    }
    return { id: result.reservation_id as string, expiresAt: result.expires_at as string };
  });

export const saveSellerPaymentSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({
      paymentMethods: z.array(z.enum(["keche", "iban", "express"])).min(1).max(3),
      paymentNumber: z.string().trim().max(40).default(""),
      iban: z.string().trim().max(80).default(""),
      accountHolder: z.string().trim().max(120).default(""),
    }).superRefine((value, ctx) => {
      if (value.paymentMethods.some((method) => method === "keche" || method === "express") &&
          value.paymentNumber.replace(/\\D/g, "").length < 9) {
        ctx.addIssue({ code: "custom", path: ["paymentNumber"], message: "Indica um número de pagamento válido para Keche/Multicaixa Express." });
      }
      if (value.paymentMethods.includes("iban") && value.iban.trim().length < 10) {
        ctx.addIssue({ code: "custom", path: ["iban"], message: "Indica um IBAN válido para transferência bancária." });
      }
    }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const seller = await getSellerContext(context.supabase, context.userId);
    const methods = [...new Set(data.paymentMethods)];
    const paymentDetails = {
      methods,
      phone_number: data.paymentNumber.trim(),
      iban: data.iban.trim(),
      account_holder: data.accountHolder.trim(),
    };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { error: sellerError } = await supabaseAdmin
      .from("sellers")
      .update({ payment_methods: methods, payment_details: paymentDetails })
      .eq("id", seller.id)
      .eq("user_id", context.userId);
    if (sellerError) {
      if (sellerError.code === "42703" || sellerError.code === "PGRST204" ||
          sellerError.message?.includes("payment_methods") || sellerError.message?.includes("payment_details")) {
        throw new Error("A estrutura de pagamentos ainda não foi aplicada à base de dados. Executa a migração de métodos de pagamento e tenta novamente.");
      }
      throw new Error(sellerError.message || "Não foi possível guardar os dados de pagamento.");
    }

    const { error: deleteError } = await (supabaseAdmin as any)
      .from("payment_methods")
      .delete()
      .eq("user_id", context.userId)
      .in("owner_type", ["seller", "both"]);
    if (deleteError) throw new Error(deleteError.message || "Não foi possível atualizar os números de pagamento.");

    const rows = methods.map((method) => ({
      user_id: context.userId,
      owner_type: "seller",
      method_type: method,
      phone_number: method === "keche" || method === "express" ? data.paymentNumber.trim() : null,
      iban: method === "iban" ? data.iban.trim() : null,
      account_holder: data.accountHolder.trim() || seller.full_name,
      is_primary: methods[0] === method,
      is_active: true,
    }));
    const { error: insertError } = await (supabaseAdmin as any).from("payment_methods").insert(rows);
    if (insertError) throw new Error(insertError.message || "Não foi possível registar os números de pagamento.");

    return { ok: true, paymentMethods: methods };
  });

export const submitCommissionPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        commissionId: z.string().uuid(),
        amount: z.number().positive(),
        paidOn: z.string().min(8).max(20),
        method: z.string().trim().min(2).max(80),
        reference: z.string().trim().max(120).default(""),
        proofPath: z.string().trim().max(300).nullable().default(null),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const seller = await getSellerContext(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: commission, error } = await supabaseAdmin
      .from("commissions")
      .select("id, seller_id, status, amount")
      .eq("id", data.commissionId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!commission || commission.seller_id !== seller.id) throw new Error("Comissão não encontrada.");
    if (commission.status === "pago") throw new Error("Esta comissão já está paga.");
    if (Math.abs(Number(commission.amount) - data.amount) > 0.01) throw new Error("O valor informado deve corresponder exatamente à comissão registada.");

    const { error: payError } = await supabaseAdmin.from("commission_payments").insert({
      commission_id: commission.id,
      seller_id: seller.id,
      amount: data.amount,
      paid_on: data.paidOn,
      method: data.method,
      reference: data.reference,
      proof_path: data.proofPath,
      status: "em_analise",
    });
    if (payError) throw new Error(payError.message);

    await supabaseAdmin.from("commissions").update({ status: "em_analise" }).eq("id", commission.id);

    await supabaseAdmin.from("notifications").insert([
      {
        type: "pagamento_informado",
        message: `${seller.store_name ?? seller.full_name} informou o pagamento de ${data.amount} Kz`,
        metadata: { commission_id: commission.id, amount: data.amount },
      },
      ...(data.proofPath
        ? [
            {
              type: "novo_comprovativo",
              message: `Novo comprovativo enviado por ${seller.store_name ?? seller.full_name}`,
              metadata: { commission_id: commission.id },
            },
          ]
        : []),
    ]);

    return { ok: true };
  });

export const updateProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => productInput.extend({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const seller = await getSellerContext(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: product } = await supabaseAdmin
      .from("products")
      .select("id, seller_id, status")
      .eq("id", data.id)
      .maybeSingle();
    if (!product || product.seller_id !== seller.id) throw new Error("Produto não encontrado.");
    if (product.status === "vendido") throw new Error("Um produto vendido não pode ser editado.");
    const { error } = await supabaseAdmin
      .from("products")
      .update({
        category_id: data.categoryId,
        name: data.name,
        description: data.description,
        price: data.price,
        quantity: data.quantity,
        location: data.location,
        contact_phone: data.contactPhone,
        condition: data.condition,
        status: "pendente",
        rejection_reason: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    await supabaseAdmin.from("product_images").delete().eq("product_id", data.id);
    if (data.imagePaths.length > 0) {
      await supabaseAdmin
        .from("product_images")
        .insert(data.imagePaths.map((url, i) => ({ product_id: data.id, url, position: i })));
    }
    await supabaseAdmin.from("notifications").insert({
      type: "produto_para_aprovacao",
      message: `Produto editado para nova aprovação: ${data.name} (${seller.store_name ?? seller.full_name})`,
      metadata: { product_id: data.id, seller_id: seller.id },
    });
    return { ok: true };
  });

export const addComment = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        productId: z.string().uuid(),
        authorName: z.string().trim().min(2, "Indique o seu nome").max(60),
        text: z.string().trim().min(2, "Escreva um comentário").max(500),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: product } = await supabaseAdmin
      .from("products")
      .select("id, status")
      .eq("id", data.productId)
      .maybeSingle();
    if (!product || !["aprovado", "vendido"].includes(product.status)) throw new Error("Produto não encontrado.");
    const { error } = await supabaseAdmin
      .from("comments")
      .insert({ product_id: data.productId, author_name: data.authorName, text: data.text });
    if (error) throw new Error(error.message);
    return { ok: true };
  });
