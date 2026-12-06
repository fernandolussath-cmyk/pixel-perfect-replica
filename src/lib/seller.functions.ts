import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { customerConfirmationAllowed } from "./whatsapp-order.rules";
import { buyerPrimaryPhoneSchema, buyerAlternatePhoneSchema } from "./buyer-contact";
import { buyerOrderLineInput } from "./buyer-order-input";

const chatContextInput = z.object({
  contextType: z.enum(["produto", "servico", "mototaxi"]),
  contextId: z.string().uuid(),
  recipientId: z.string().uuid(),
});

export const createChatConversation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => chatContextInput.parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let recipientUserId: string | null = null;

    if (data.contextType === "mototaxi") {
      const { data: driver, error } = await supabaseAdmin
        .from("mototaxi_drivers")
        .select("user_id, approval_status")
        .eq("id", data.recipientId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!driver?.user_id || driver.approval_status !== "aprovado") throw new Error("Este motorista não está disponível para conversa.");
      recipientUserId = driver.user_id;
    } else {
      const { data: seller, error } = await supabaseAdmin
        .from("sellers")
        .select("user_id")
        .eq("id", data.recipientId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!seller?.user_id) throw new Error("Vendedor não encontrado.");
      recipientUserId = seller.user_id;
    }

    if (recipientUserId === context.userId) throw new Error("Não podes abrir um chat contigo mesmo.");

    const { data: conversation, error } = await supabaseAdmin
      .from("chat_conversations")
      .upsert({
        context_type: data.contextType,
        context_id: data.contextId,
        customer_user_id: context.userId,
        recipient_user_id: recipientUserId,
        status: "aberta",
        last_message_at: new Date().toISOString(),
      }, { onConflict: "context_type,context_id,customer_user_id,recipient_user_id" })
      .select("id,context_type,context_id,customer_user_id,recipient_user_id,status")
      .single();
    if (error) throw new Error(error.message);

    await supabaseAdmin.from("chat_presence").upsert({
      user_id: context.userId,
      available: true,
      last_seen_at: new Date().toISOString(),
    });

    return conversation;
  });

const productInputBase = z.object({
  name: z.string().trim().min(2, "Indique o nome do produto").max(120),
  categoryId: z.string().uuid().nullable(),
  description: z.string().trim().max(2000).default(""),
  price: z.number().nonnegative().max(1_000_000_000),
  originalPrice: z.number().positive().max(1_000_000_000).nullable().default(null),
  deliveryFee: z.number().nonnegative().max(1_000_000_000),
  deliveryScope: z.enum(["municipality", "province"]),
  affiliateEnabled: z.boolean().default(false),
  affiliateCommissionPercent: z.number().min(0).max(100).default(0),
  minOrderQuantity: z.number().int().min(1).max(100000),
  quantity: z.number().int().min(0).max(100000),
  location: z.string().trim().min(2).max(120),
  deliveryLocation: z.string().trim().min(5, "Indique um local público de entrega").max(240),
  contactPhone: z.string().trim().min(6).max(40),
  condition: z.enum(["novo", "usado"]),
  imagePaths: z.array(z.string().trim().min(1).max(300)).max(8).default([]),
  variants: z.array(z.object({ label: z.string().trim().min(1).max(120), imageUrl: z.string().trim().min(1).max(300), price: z.number().nonnegative().max(1_000_000_000), quantity: z.number().int().min(0).max(100000) })).max(10).default([]),
});

function productRefinements(data: z.infer<typeof productInputBase>, ctx: z.RefinementCtx) {
  if (data.originalPrice !== null && data.originalPrice <= data.price) ctx.addIssue({ code: "custom", message: "O preço antigo deve ser superior ao preço actual.", path: ["originalPrice"] });
  if (data.variants.length === 1) ctx.addIssue({ code: "custom", message: "Adiciona pelo menos duas opções ou utiliza uma publicação normal.", path: ["variants"] });
  if (data.variants.length && data.variants.reduce((sum, v) => sum + v.quantity, 0) !== data.quantity) ctx.addIssue({ code: "custom", message: "O stock geral deve corresponder à soma do stock das opções.", path: ["quantity"] });
  if (data.quantity !== 0 && data.minOrderQuantity > data.quantity) ctx.addIssue({ code: "custom", message: "A quantidade mínima não pode ser superior ao stock disponível.", path: ["minOrderQuantity"] });
}

const productInput = productInputBase.superRefine(productRefinements);
const updateProductInput = productInputBase.extend({ id: z.string().uuid() }).superRefine(productRefinements);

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

const sellerActivationInput = z.object({
  fullName: z.string().trim().min(3).max(120),
  storeName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(6).max(40),
  province: z.string().trim().min(2).max(80),
  municipality: z.string().trim().min(2).max(80),
  address: z.string().trim().min(2).max(200),
});

export const activateMySellerProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => sellerActivationInput.parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: existing, error: readError } = await supabaseAdmin
      .from("sellers")
      .select("id,account_status,store_name")
      .eq("user_id", context.userId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (existing && existing.account_status !== "ativa") {
      throw new Error("O perfil comercial está bloqueado ou suspenso. Contacta a administração.");
    }

    let sellerId = existing?.id;
    let created = false;
    if (existing) {
      const { error } = await supabaseAdmin.from("sellers").update({
        full_name: data.fullName,
        store_name: existing.store_name?.trim() ? existing.store_name : data.storeName,
        phone: data.phone,
        province: data.province,
        municipality: data.municipality,
        address: data.address,
      }).eq("id", existing.id).eq("user_id", context.userId);
      if (error) throw new Error(error.message || "Não foi possível actualizar o perfil comercial.");
    } else {
      const { data: inserted, error } = await supabaseAdmin.from("sellers").insert({
        user_id: context.userId,
        full_name: data.fullName,
        store_name: data.storeName,
        phone: data.phone,
        province: data.province,
        municipality: data.municipality,
        address: data.address,
        account_status: "ativa",
        can_publish: true,
      }).select("id").single();
      if (error || !inserted) throw new Error(error?.message || "Não foi possível activar o perfil comercial.");
      sellerId = inserted.id;
      created = true;
    }

    const { error: roleError } = await supabaseAdmin.from("user_roles").upsert(
      { user_id: context.userId, role: "seller" },
      { onConflict: "user_id,role" },
    );
    if (roleError) {
      if (created && sellerId) await supabaseAdmin.from("sellers").delete().eq("id", sellerId).eq("user_id", context.userId);
      throw new Error(roleError.message || "Não foi possível concluir a activação do perfil comercial.");
    }

    return { id: sellerId, ok: true };
  });

export const getChatInbox = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .from("chat_conversations")
      .select("id,context_type,context_id,customer_user_id,recipient_user_id,status,last_message_at")
      .or(`customer_user_id.eq.${context.userId},recipient_user_id.eq.${context.userId}`)
      .order("last_message_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);

    const userIds = [...new Set((rows ?? []).map((row: any) =>
      row.customer_user_id === context.userId ? row.recipient_user_id : row.customer_user_id
    ))];
    const [profiles, sellers, drivers, presence] = await Promise.all([
      userIds.length ? supabaseAdmin.from("profiles").select("id,full_name").in("id", userIds) : Promise.resolve({data:[],error:null}),
      userIds.length ? supabaseAdmin.from("sellers").select("user_id,full_name,store_name").in("user_id", userIds) : Promise.resolve({data:[],error:null}),
      userIds.length ? supabaseAdmin.from("mototaxi_drivers").select("user_id,full_name,phone").in("user_id", userIds) : Promise.resolve({data:[],error:null}),
      userIds.length ? supabaseAdmin.from("chat_presence").select("user_id,available,last_seen_at").in("user_id", userIds) : Promise.resolve({data:[],error:null}),
    ]);
    if (profiles.error) throw new Error(profiles.error.message);
    if (sellers.error) throw new Error(sellers.error.message);
    if (drivers.error) throw new Error(drivers.error.message);
    if (presence.error) throw new Error(presence.error.message);

    const names = new Map<string,string>();
    for (const row of profiles.data ?? []) if (row.full_name) names.set(row.id,row.full_name);
    for (const row of sellers.data ?? []) names.set(row.user_id,row.store_name || row.full_name || names.get(row.user_id) || "Vendedor");
    for (const row of drivers.data ?? []) names.set(row.user_id,row.full_name || names.get(row.user_id) || "Motorista");

    const now = Date.now();
    const online = new Map<string,boolean>((presence.data ?? []).map((p:any) => [p.user_id, Boolean(p.available) && now - new Date(p.last_seen_at).getTime() < 2 * 60 * 1000]));
    return (rows ?? []).map((row:any) => {
      const otherUserId = row.customer_user_id === context.userId ? row.recipient_user_id : row.customer_user_id;
      return {
        ...row,
        other_user_id: otherUserId,
        other_name: names.get(otherUserId) || "Utilizador",
        other_online: online.get(otherUserId) ?? false,
      };
    });
  });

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
        price: data.variants.length ? Math.min(...data.variants.map((variant) => variant.price)) : data.price,
        original_price: data.originalPrice,
        delivery_fee: data.deliveryFee,
        delivery_scope: data.deliveryScope,
        affiliate_enabled: data.affiliateEnabled,
        affiliate_commission_percent: data.affiliateEnabled ? data.affiliateCommissionPercent : 0,
        min_order_quantity: data.minOrderQuantity,
        quantity: data.variants.length ? data.variants.reduce((sum, variant) => sum + variant.quantity, 0) : data.quantity,
        location: data.location,
        delivery_location: data.deliveryLocation,
        contact_phone: data.contactPhone,
        condition: data.condition,
        status: "pendente",
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message || "Não foi possível guardar o produto.");

    if (data.variants.length > 0) {
      const variantRows = data.variants.map((variant, position) => ({
        product_id: product.id, label: variant.label, image_url: variant.imageUrl,
        price: variant.price, quantity: variant.quantity, position,
      }));
      const { error: variantsError } = await (supabaseAdmin as any).from("product_variants").insert(variantRows);
      if (variantsError) {
        await supabaseAdmin.from("products").delete().eq("id", product.id).eq("seller_id", seller.id);
        throw new Error(variantsError.message || "Não foi possível guardar as opções do produto.");
      }
    }

    if (data.imagePaths.length > 0 || data.variants.length > 0) {
      const listingImages = data.imagePaths.length > 0 ? data.imagePaths : data.variants.slice(0, 1).map((variant) => variant.imageUrl);
      const rows = listingImages.map((url: string, i: number) => ({ product_id: product.id, url, position: i }));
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
  province: z.string().trim().min(2).max(80),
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
    const { data: serviceMunicipality, error: municipalityError } = await context.supabase.from("municipalities").select("id").eq("country", "Angola").eq("active", true).eq("province", data.province).eq("name", data.municipality).maybeSingle();
    if (municipalityError) throw new Error(municipalityError.message);
    if (!serviceMunicipality) throw new Error("Seleciona uma província e um município válidos.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const fullPayload = {
      seller_id: seller.id,
      title: data.title,
      category: data.category,
      description: data.description,
      price_from: data.priceFrom,
      pricing_details: data.pricingDetails,
      province: data.province,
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
    };

    let service: { id: string } | null = null;
    const first = await (supabaseAdmin as any)
      .from("services")
      .insert(fullPayload)
      .select("id")
      .single();

    if (!first.error) {
      service = first.data;
    } else {
      // Some Lovable deployments still have the original services schema
      // without the later profile columns. Retry using only the original fields.
      const message = String(first.error.message ?? "");
      const isSchemaMismatch =
        ["PGRST204", "42703", "42P01"].includes(first.error.code) ||
        /column .* does not exist|could not find the table|schema cache|relation .* does not exist/i.test(message);

      if (!isSchemaMismatch) {
        throw new Error(message || "Não foi possível guardar o serviço.");
      }

      const fallback = await (supabaseAdmin as any)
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
          status: "pendente",
        })
        .select("id")
        .single();

      if (fallback.error) {
        throw new Error(`${fallback.error.message || "Não foi possível guardar o serviço."} (estrutura de serviços incompleta no Supabase)`);
      }
      service = fallback.data;
    }
    if (!service) throw new Error("Não foi possível guardar o serviço.");

    await supabaseAdmin.from("notifications").insert({
      type: "servico_para_aprovacao",
      message: `Novo serviço para aprovação: ${data.title} (${seller.store_name ?? seller.full_name})`,
      metadata: { service_id: service.id, seller_id: seller.id },
    });

    return { id: service.id };
  });

export const markProductSold = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({
      productId: z.string().uuid(),
      variantId: z.string().uuid().nullable().optional(),
      quantity: z.number().int().min(1).max(100000),
      amount: z.number().positive().max(1_000_000_000),
      buyerName: z.string().trim().min(2, "Indica o nome do comprador").max(120),
      buyerPhone: z.string().trim().max(40).optional().default(""),
      buyerAddress: z.string().trim().max(240).optional().default(""),
      publicLandmarks: z.string().trim().max(240).optional().default(""),
      paymentMethod: z.enum(["keche", "iban", "express", "outro"]),
    }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const seller = await getSellerContext(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    if (data.variantId) {
      const { data: variantResult, error: variantError } = await (supabaseAdmin as any).rpc("register_product_variant_sale", {
        _product_id: data.productId,
        _variant_id: data.variantId,
        _seller_id: seller.id,
        _quantity: data.quantity,
        _amount: data.amount,
        _buyer_name: data.buyerName,
        _buyer_phone: data.buyerPhone,
        _buyer_address: data.buyerAddress,
        _public_landmarks: data.publicLandmarks,
        _payment_method: data.paymentMethod,
      });
      if (variantError) throw new Error(variantError.message || "Não foi possível registar a venda desta opção.");
      const variantRow = Array.isArray(variantResult) ? variantResult[0] : variantResult;
      if (!variantRow?.sale_id) throw new Error("A venda da opção não foi confirmada pelo sistema.");
      return {
        saleId: variantRow.sale_id as string,
        commissionAmount: Number(variantRow.commission_amount),
        remainingQuantity: Number(variantRow.remaining_quantity ?? 0),
      };
    }

    const { data: existingVariants, error: variantsError } = await (supabaseAdmin as any)
      .from("product_variants").select("id").eq("product_id", data.productId).eq("active", true).limit(1);
    if (!variantsError && existingVariants?.length) {
      throw new Error("Este anúncio tem várias opções. Selecciona a opção vendida antes de registar a venda.");
    }
    if (variantsError && !["42P01", "PGRST205"].includes(variantsError.code)) throw new Error(variantsError.message);

    const rpcArgs = {
      _product_id: data.productId,
      _seller_id: seller.id,
      _quantity: data.quantity,
      _amount: data.amount,
      _buyer_name: data.buyerName,
      _buyer_phone: data.buyerPhone,
      _buyer_address: data.buyerAddress,
      _public_landmarks: data.publicLandmarks,
      _payment_method: data.paymentMethod,
    };
    const { data: result, error: rpcError } = await (supabaseAdmin as any).rpc("register_product_sale", rpcArgs);
    if (!rpcError) {
      const row = Array.isArray(result) ? result[0] : result;
      if (!row?.sale_id) throw new Error("A venda não foi confirmada pelo sistema.");
      return {
        saleId: row.sale_id as string,
        commissionAmount: Number(row.commission_amount),
        remainingQuantity: Number(row.remaining_quantity ?? 0),
      };
    }

    // Compatibility fallback for deployments where the new RPC migration has
    // not reached the database yet. The conditional stock update prevents two
    // simultaneous registrations from selling the same units.
    const missingRpc =
      rpcError.code === "PGRST202" ||
      rpcError.code === "42883" ||
      /register_product_sale|could not find the function|function .* does not exist/i.test(rpcError.message ?? "");
    if (!missingRpc) throw new Error(rpcError.message || "Não foi possível registar a venda.");

    const { data: product, error: productError } = await supabaseAdmin
      .from("products")
      .select("id,name,price,quantity,sold_count,status")
      .eq("id", data.productId)
      .eq("seller_id", seller.id)
      .maybeSingle();
    if (productError) throw new Error(productError.message);
    if (!product) throw new Error("Produto não encontrado na tua conta.");
    if (product.status !== "aprovado") throw new Error("Só podes registar vendas de produtos aprovados e disponíveis.");
    if (!Number.isInteger(product.quantity) || product.quantity < data.quantity) {
      throw new Error(`Stock insuficiente. Estão disponíveis ${product.quantity ?? 0} unidade(s).`);
    }

    const remaining = product.quantity - data.quantity;
    const nextSoldCount = Number(product.sold_count ?? 0) + data.quantity;
    const { data: updated, error: stockError } = await supabaseAdmin
      .from("products")
      .update({
        quantity: remaining,
        sold_count: nextSoldCount,
        status: remaining === 0 ? "vendido" : "aprovado",
        updated_at: new Date().toISOString(),
      })
      .eq("id", product.id)
      .eq("seller_id", seller.id)
      .eq("quantity", product.quantity)
      .eq("status", "aprovado")
      .select("id")
      .maybeSingle();
    if (stockError) throw new Error(stockError.message);
    if (!updated) throw new Error("O stock foi alterado por outra operação. Atualiza a página e tenta novamente.");

    const salePayload = {
      product_id: product.id,
      seller_id: seller.id,
      buyer_name: data.buyerName,
      buyer_phone: data.buyerPhone || null,
      buyer_address: data.buyerAddress || null,
      public_landmarks: data.publicLandmarks || null,
      payment_method: data.paymentMethod,
      amount: data.amount,
      quantity: data.quantity,
      sold_at: new Date().toISOString(),
      status: "registada",
    };
    let sale: any = null;
    let saleError: any = null;
    const firstInsert = await (supabaseAdmin as any).from("sales").insert(salePayload).select("id").single();
    sale = firstInsert.data;
    saleError = firstInsert.error;
    if (saleError && (saleError.code === "42703" || saleError.code === "PGRST204" || /column .* does not exist|could not find .* column/i.test(saleError.message ?? ""))) {
      const legacyInsert = await (supabaseAdmin as any).from("sales").insert({
        product_id: product.id,
        seller_id: seller.id,
        buyer_name: data.buyerName,
        amount: data.amount,
        sold_at: new Date().toISOString(),
        status: "registada",
      }).select("id").single();
      sale = legacyInsert.data;
      saleError = legacyInsert.error;
    }
    if (saleError || !sale?.id) {
      await supabaseAdmin.from("products").update({
        quantity: product.quantity,
        sold_count: Number(product.sold_count ?? 0),
        status: "aprovado",
        updated_at: new Date().toISOString(),
      }).eq("id", product.id).eq("quantity", remaining);
      throw new Error(saleError?.message || "Não foi possível guardar a venda.");
    }

    const commissionAmount = Math.round(data.amount * 0.055 * 100) / 100;
    const { error: commissionError } = await supabaseAdmin.from("commissions").insert({
      sale_id: sale.id,
      seller_id: seller.id,
      percent: 5.5,
      amount: commissionAmount,
      status: "pendente",
    });
    if (commissionError) {
      await supabaseAdmin.from("sales").delete().eq("id", sale.id);
      await supabaseAdmin.from("products").update({
        quantity: product.quantity,
        sold_count: Number(product.sold_count ?? 0),
        status: "aprovado",
        updated_at: new Date().toISOString(),
      }).eq("id", product.id).eq("quantity", remaining);
      throw new Error(commissionError.message || "Não foi possível registar a comissão da venda.");
    }

    await supabaseAdmin.from("notifications").insert({
      type: "produto_vendido",
      message: `Venda registada: ${data.quantity} unidade(s) de ${product.name}`,
      metadata: {
        product_id: product.id,
        sale_id: sale.id,
        seller_id: seller.id,
        buyer_name: data.buyerName,
        quantity: data.quantity,
        amount: data.amount,
        remaining_quantity: remaining,
      },
    });

    return { saleId: sale.id as string, commissionAmount, remainingQuantity: remaining };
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
    const { error } = await supabaseAdmin
      .from("products")
      .update({ delivery_location: data.deliveryLocation, updated_at: new Date().toISOString() })
      .eq("id", data.productId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getPublicProductDetail = createServerFn({ method: "GET" })
  .inputValidator((data: unknown) => z.object({ productId: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: product, error } = await supabaseAdmin
      .from("products")
      .select("id, seller_id, category_id, name, description, price, original_price, delivery_fee, delivery_scope, affiliate_enabled, affiliate_commission_percent, min_order_quantity, quantity, location, delivery_location, contact_phone, condition, status, sold_count, created_at, is_demo")
      .eq("id", data.productId)
      .in("status", ["aprovado", "reservado"])
      .maybeSingle();
    if (error) throw new Error(error.message || "Não foi possível carregar o produto.");
    if (!product) return null;

    const [imagesResult, sellerResult, categoryResult, variantsResult] = await Promise.all([
      supabaseAdmin.from("product_images").select("url, position").eq("product_id", product.id).order("position"),
      supabaseAdmin.from("sellers").select("id, full_name, store_name, municipality, province, phone").eq("id", product.seller_id).maybeSingle(),
      product.category_id
        ? supabaseAdmin.from("categories").select("name, slug").eq("id", product.category_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      (supabaseAdmin as any).from("product_variants").select("id,label,image_url,price,quantity,sold_count,position").eq("product_id", product.id).eq("active", true).order("position"),
    ]);
    if (imagesResult.error) throw new Error(imagesResult.error.message);
    if (sellerResult.error) throw new Error(sellerResult.error.message);
    if (categoryResult.error) throw new Error(categoryResult.error.message);
    if (variantsResult.error && variantsResult.error.code !== "42P01" && variantsResult.error.code !== "PGRST205") throw new Error(variantsResult.error.message);
    const { data: activeVariantReservations, error: activeVariantReservationsError } = await (supabaseAdmin as any)
      .from("product_reservations")
      .select("variant_id,requested_quantity")
      .eq("product_id", product.id)
      .eq("status", "active")
      .gt("expires_at", new Date().toISOString())
      .not("variant_id", "is", null);
    if (activeVariantReservationsError && !["42P01", "42703", "PGRST205", "PGRST204"].includes(activeVariantReservationsError.code)) throw new Error(activeVariantReservationsError.message);
    const pendingByVariant = new Map<string, number>();
    for (const reservation of activeVariantReservationsError ? [] : activeVariantReservations ?? []) {
      const variantId = String(reservation.variant_id);
      pendingByVariant.set(variantId, (pendingByVariant.get(variantId) ?? 0) + Number(reservation.requested_quantity ?? 0));
    }

    // Payment settings are optional marketplace metadata. Never let a missing
    // payment table/column prevent the product details page from loading.
    let paymentMethods: string[] = [];
    if (sellerResult.data) {
      const { data: tableMethods, error: tableError } = await (supabaseAdmin as any)
        .from("seller_payment_methods")
        .select("method")
        .eq("seller_id", product.seller_id)
        .order("method");

      if (!tableError && Array.isArray(tableMethods)) {
        paymentMethods = tableMethods
          .map((row: any) => row.method)
          .filter((method: unknown): method is string => typeof method === "string");
      } else {
        const { data: sellerMethods, error: sellerMethodsError } = await supabaseAdmin
          .from("sellers")
          .select("payment_methods")
          .eq("id", product.seller_id)
          .maybeSingle();

        if (!sellerMethodsError && Array.isArray(sellerMethods?.payment_methods)) {
          paymentMethods = sellerMethods.payment_methods
            .filter((method: unknown): method is string => typeof method === "string");
        } else {
          const { data: legacySettings, error: legacyError } = await supabaseAdmin
            .from("sellers")
            .select("payment_details")
            .eq("id", product.seller_id)
            .maybeSingle();

          if (!legacyError && Array.isArray((legacySettings?.payment_details as any)?.methods)) {
            paymentMethods = (legacySettings!.payment_details as any).methods
              .filter((method: unknown): method is string => typeof method === "string");
          }
        }
      }
    }

    return {
      ...product,
      product_images: imagesResult.data ?? [],
      variants: (variantsResult.data ?? []).map((variant: any) => ({ ...variant, quantity: Math.max(0, Number(variant.quantity) - (pendingByVariant.get(String(variant.id)) ?? 0)) })),
      sellers: sellerResult.data ? {
        id: sellerResult.data.id,
        full_name: sellerResult.data.full_name,
        store_name: sellerResult.data.store_name,
        municipality: sellerResult.data.municipality,
        province: sellerResult.data.province,
        phone: sellerResult.data.phone,
        payment_methods: paymentMethods,
      } : null,
      categories: categoryResult.data,
    };
  });

async function resolveEligibleAffiliateCode(supabaseAdmin: any, rawCode: string | null | undefined): Promise<string | null> {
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

export const reserveProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    buyerOrderLineInput.extend({
      buyerName: z.string().trim().min(2, "Indica o teu nome").max(120),
      buyerPhone: buyerPrimaryPhoneSchema,
      buyerAlternatePhone: buyerAlternatePhoneSchema,
      buyerWhatsAppConsent: z.boolean().default(false),
      buyerAddress: z.string().trim().min(3, "Indica a morada de entrega").max(240),
      publicLandmarks: z.string().trim().min(3, "Indica pontos de referência públicos").max(240),
      buyerMunicipality: z.string().trim().min(2).max(120),
      buyerProvince: z.string().trim().min(2).max(80),
    }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const eligibleAffiliateCode = await resolveEligibleAffiliateCode(supabaseAdmin, data.affiliateCode);
    const rpcName = data.variantId ? "reserve_product_variant_with_contacts" : "reserve_product_with_contacts";
    const rpcArgs = {
      _product_id: data.productId,
      _buyer_name: data.buyerName,
      _buyer_phone: data.buyerPhone,
      _buyer_alternate_phone: data.buyerAlternatePhone,
      _buyer_address: data.buyerAddress,
      _public_landmarks: data.publicLandmarks,
      _payment_method: data.paymentMethod,
      _quantity: data.quantity,
      _buyer_municipality: data.buyerMunicipality,
      _buyer_province: data.buyerProvince,
      _affiliate_code: eligibleAffiliateCode,
      ...(data.variantId ? { _variant_id: data.variantId } : {}),
    };
    const { data: reservation, error } = await (supabaseAdmin as any).rpc(rpcName, rpcArgs);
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

    const { data: linkedReservation, error: linkError } = await (supabaseAdmin as any)
      .from("product_reservations")
      .update({ buyer_user_id: context.userId })
      .eq("id", String(result.reservation_id))
      .is("buyer_user_id", null)
      .select("id")
      .maybeSingle();
    if (linkError || !linkedReservation) {
      throw new Error("A encomenda foi criada, mas não foi possível associá-la à tua conta. Guarda o código de acompanhamento e contacta o suporte.");
    }

    const { data: trackingRow, error: trackingError } = await supabaseAdmin
      .from("product_reservations")
      .select("tracking_code,unit_price_snapshot,delivery_fee_snapshot,delivery_included_snapshot,variant_label_snapshot")
      .eq("id", String(result.reservation_id))
      .maybeSingle();
    if (trackingError) console.error("Não foi possível obter o código de acompanhamento:", trackingError.message);
    const trackingCode = String(trackingRow?.tracking_code ?? "");

    let whatsappSent = false;
    try {
      const { data: product } = await supabaseAdmin
        .from("products")
        .select("name,price,contact_phone,seller_id")
        .eq("id", data.productId)
        .maybeSingle();

      if (product?.seller_id) {
        const { pushEvents } = await import("@/lib/push.server");
        await pushEvents.newOrderToSeller(product.seller_id, `${product.name || "Produto"}${trackingRow?.variant_label_snapshot ? ` — ${trackingRow.variant_label_snapshot}` : ""}`, data.quantity);
      }
      const { data: seller } = product?.seller_id
        ? await supabaseAdmin.from("sellers").select("phone").eq("id", product.seller_id).maybeSingle()
        : { data: null };

      const { sendWhatsAppOrderNotification } = await import("@/lib/whatsapp.server");
      const recipientPhone = product?.contact_phone || seller?.phone || "";
      const whatsappResult = await sendWhatsAppOrderNotification({
        recipientPhone,
        productName: product?.name ? `${product.name}${trackingRow?.variant_label_snapshot ? ` — ${trackingRow.variant_label_snapshot}` : ""}` : "Produto",
        buyerName: data.buyerName,
        buyerPhone: data.buyerPhone,
        quantity: data.quantity,
        totalKz: Number(trackingRow?.unit_price_snapshot ?? result.unit_price ?? product?.price ?? 0) * data.quantity + Number(trackingRow?.delivery_fee_snapshot ?? result.delivery_fee ?? 0),
        buyerAddress: data.buyerAddress,
        publicLandmarks: data.publicLandmarks,
        paymentMethod: data.paymentMethod,
        reservationId: String(result.reservation_id),
        trackingCode,
      });
      whatsappSent = whatsappResult.sent;
      if (!whatsappSent && whatsappResult.reason) {
        console.warn(whatsappResult.reason);
      }
    } catch (whatsappError) {
      // The order remains valid even if Meta is temporarily unavailable.
      console.error("Automatic WhatsApp notification failed:", whatsappError);
    }

    let buyerWhatsAppSent = false;
    if (customerConfirmationAllowed(data.buyerWhatsAppConsent, String(result.reservation_id))) {
      try {
        const { sendWhatsAppBuyerConfirmation } = await import("@/lib/whatsapp.server");
        const confirmation = await sendWhatsAppBuyerConfirmation({
          consent: data.buyerWhatsAppConsent,
          recipientPhone: data.buyerPhone, buyerName: data.buyerName,
          reservationId: String(result.reservation_id), trackingCodes: [trackingCode],
          itemsSummary: "", totalKz: 0, sellerName: "", buyerAddress: data.buyerAddress,
        });
        buyerWhatsAppSent = confirmation.sent;
      } catch (error) {
        // A successful order is never rolled back due to a messaging failure.
        console.error("Buyer WhatsApp confirmation failed:", error instanceof Error ? error.message : "unavailable");
      }
    }

    return {
      buyerWhatsAppSent,
      id: result.reservation_id as string,
      trackingCode,
      expiresAt: result.expires_at as string,
      remainingQuantity: Number(result.remaining_quantity ?? 0),
      whatsappSent,
      unitPrice: Number(trackingRow?.unit_price_snapshot ?? result.unit_price ?? 0),
      deliveryFee: Number(trackingRow?.delivery_fee_snapshot ?? result.delivery_fee ?? 0),
      deliveryIncluded: Boolean(trackingRow?.delivery_included_snapshot ?? result.delivery_included ?? false),
    };
  });


const cartCheckoutInput = z.object({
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

export const reserveCartProducts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => cartCheckoutInput.parse(data))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const uniqueLineKeys = new Set(data.items.map((item) => `${item.productId}:${item.variantId ?? ""}`));
    if (uniqueLineKeys.size !== data.items.length) {
      throw new Error("O carrinho contém opções duplicadas. Actualiza-o e tenta novamente.");
    }

    const eligibleCartItems = await Promise.all(data.items.map(async (item) => ({
      ...item,
      affiliateCode: await resolveEligibleAffiliateCode(supabaseAdmin, item.affiliateCode),
    })));
    const cartRpcArgs = {
      _items: eligibleCartItems.map((item) => ({
        productId: item.productId,
        variantId: item.variantId ?? null,
        quantity: item.quantity,
        paymentMethod: item.paymentMethod,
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
    const { data: linkedReservations, error: linkError } = await (supabaseAdmin as any)
      .from("product_reservations")
      .update({ buyer_user_id: context.userId })
      .in("id", reservationIds)
      .is("buyer_user_id", null)
      .select("id");
    if (linkError || (linkedReservations ?? []).length !== reservationIds.length) {
      throw new Error("As encomendas foram criadas, mas não foi possível associá-las à tua conta. Guarda os códigos de acompanhamento e contacta o suporte.");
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
      reservations: reservations.map((row: any) => ({
        id: String(row.reservation_id),
        trackingCode: trackingCodes.get(String(row.reservation_id)) || "",
        productName: String(row.product_name || "Produto"),
        quantity: Number(row.quantity || 1),
        sellerId: String(row.seller_id),
        expiresAt: String(row.expires_at),
      })),
      whatsappSent,
      buyerWhatsAppSent,
    };
  });

export const getMyBuyerOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await (supabaseAdmin as any)
      .from("product_reservations")
      .select("id,tracking_code,product_id,variant_label_snapshot,requested_quantity,status,created_at,expires_at,status_history,unit_price_snapshot,delivery_fee_snapshot")
      .eq("buyer_user_id", context.userId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message || "Não foi possível carregar o teu histórico de compras.");
    if (!rows?.length) return [];
    const productIds = [...new Set<string>(rows.map((row: any) => String(row.product_id)))];
    const { data: products, error: productsError } = await supabaseAdmin
      .from("products")
      .select("id,name")
      .in("id", productIds);
    if (productsError) throw new Error(productsError.message);
    const names = new Map((products ?? []).map((product: any) => [product.id, product.name]));
    return rows.map((row: any) => ({
      id: String(row.id),
      trackingCode: String(row.tracking_code || ""),
      productName: `${names.get(row.product_id) || "Produto"}${row.variant_label_snapshot ? ` — ${row.variant_label_snapshot}` : ""}`,
      quantity: Number(row.requested_quantity || 1),
      status: String(row.status),
      createdAt: String(row.created_at),
      expiresAt: row.expires_at ? String(row.expires_at) : null,
      unitPrice: Number(row.unit_price_snapshot || 0),
      deliveryFee: Number(row.delivery_fee_snapshot || 0),
      history: (Array.isArray(row.status_history) ? row.status_history : []).map((entry: any) => ({
        status: String(entry.status),
        createdAt: String(entry.created_at),
      })),
    }));
  });

export const getSellerPendingProductReservations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const seller = await getSellerContext(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: reservations, error } = await (supabaseAdmin as any)
      .from("product_reservations")
      .select("id,tracking_code,product_id,variant_id,variant_label_snapshot,buyer_name,buyer_phone,buyer_alternate_phone,buyer_address,public_landmarks,payment_method,requested_quantity,unit_price_snapshot,delivery_fee_snapshot,delivery_included_snapshot,created_at,expires_at,status")
      .eq("seller_id", seller.id)
      .eq("status", "active")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message || "Não foi possível carregar os pedidos de compra.");
    const rows = reservations ?? [];
    if (!rows.length) return [];
    const productIds = [...new Set<string>(rows.map((row: any) => row.product_id as string))];
    const { data: products, error: productsError } = await supabaseAdmin
      .from("products")
      .select("id,name,price,quantity")
      .in("id", productIds);
    if (productsError) throw new Error(productsError.message || "Não foi possível carregar os produtos dos pedidos.");
    const byId = new Map((products ?? []).map((product: any) => [product.id, product]));
    return rows.map((row: any) => ({
      ...row,
      product: byId.get(row.product_id) ?? null,
    }));
  });

export const confirmProductReservation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ reservationId: z.string().uuid() }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const seller = await getSellerContext(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: result, error } = await (supabaseAdmin as any).rpc(
      "confirm_product_reservation",
      { _reservation_id: data.reservationId, _seller_id: seller.id },
    );
    if (error) throw new Error(error.message || "Não foi possível confirmar a venda.");
    const row = Array.isArray(result) ? result[0] : result;
    if (!row?.sale_id) throw new Error("O sistema não confirmou o registo da venda.");
    return {
      saleId: row.sale_id as string,
      commissionAmount: Number(row.commission_amount ?? 0),
      remainingQuantity: Number(row.remaining_quantity ?? 0),
    };
  });


function normalizeAngolaTrackingPhone(value: string): string {
  const digits = value.replace(/\D/g, "").replace(/^00/, "");
  if (digits.startsWith("244")) return digits;
  if (digits.length === 9 && digits.startsWith("9")) return `244${digits}`;
  if (digits.length === 10 && digits.startsWith("09")) return `244${digits.slice(1)}`;
  return digits;
}

const publicTrackingInput = z.object({
  trackingCode: z.string().trim().toUpperCase().regex(/^[0-9A-F]{16}$/, "Código de acompanhamento inválido."),
  buyerPhone: z.string().trim().min(6).max(40),
});

export const trackPublicOrder = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => publicTrackingInput.parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: reservation, error } = await (supabaseAdmin as any)
      .from("product_reservations")
      .select("id,tracking_code,buyer_phone,status,created_at,product_id,variant_label_snapshot,status_history")
      .eq("tracking_code", data.trackingCode)
      .maybeSingle();
    if (error) throw new Error("Não foi possível consultar a encomenda. Tenta novamente.");
    if (!reservation || normalizeAngolaTrackingPhone(reservation.buyer_phone) !== normalizeAngolaTrackingPhone(data.buyerPhone)) {
      throw new Error("Não encontrámos uma encomenda com esse código e telefone.");
    }
    const { data: product } = await supabaseAdmin
      .from("products").select("name").eq("id", reservation.product_id).maybeSingle();
    return {
      trackingCode: reservation.tracking_code as string,
      productName: `${product?.name ?? "Produto"}${reservation.variant_label_snapshot ? ` — ${reservation.variant_label_snapshot}` : ""}`,
      status: reservation.status as string,
      createdAt: reservation.created_at as string,
      history: (Array.isArray(reservation.status_history) && reservation.status_history.length
        ? reservation.status_history
        : [{ status: reservation.status, created_at: reservation.created_at }]).map((entry: any) => ({
          status: String(entry.status),
          createdAt: String(entry.created_at),
        })),
    };
  });

export const getSellerTrackedProductReservations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const seller = await getSellerContext(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await (supabaseAdmin as any)
      .from("product_reservations")
      .select("id,tracking_code,product_id,variant_id,variant_label_snapshot,buyer_name,requested_quantity,created_at,status")
      .eq("seller_id", seller.id)
      .in("status", ["confirmed", "preparing", "shipped"])
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message || "Não foi possível carregar as encomendas em acompanhamento.");
    const productIds = [...new Set<string>((rows ?? []).map((row: any) => String(row.product_id)))];
    if (!productIds.length) return [];
    const { data: products, error: productsError } = await supabaseAdmin
      .from("products").select("id,name").in("id", productIds);
    if (productsError) throw new Error(productsError.message);
    const names = new Map((products ?? []).map((row: any) => [row.id, row.name]));
    return (rows ?? []).map((row: any) => ({ ...row, product_name: `${names.get(row.product_id) ?? "Produto"}${row.variant_label_snapshot ? ` — ${row.variant_label_snapshot}` : ""}` }));
  });

export const updateReservationTrackingStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({
    reservationId: z.string().uuid(),
    status: z.enum(["preparing", "shipped", "refused"]),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const seller = await getSellerContext(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: reservation, error: readError } = await (supabaseAdmin as any)
      .from("product_reservations")
      .select("id,status,seller_id")
      .eq("id", data.reservationId)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!reservation || reservation.seller_id !== seller.id) throw new Error("Encomenda não encontrada.");
    const allowed: Record<string, string[]> = {
      confirmed: ["preparing"],
      preparing: ["shipped"],
      active: ["refused"],
    };
    if (!(allowed[reservation.status] ?? []).includes(data.status)) {
      throw new Error("Esta actualização não é permitida para o estado actual da encomenda.");
    }
    const updatePayload: Record<string, unknown> = { status: data.status };
    if (["delivered", "refused"].includes(data.status)) {
      updatePayload["resolved_at"] = new Date().toISOString();
    }
    const { data: updatedReservation, error: updateError } = await (supabaseAdmin as any)
      .from("product_reservations")
      .update(updatePayload)
      .eq("id", data.reservationId)
      .eq("seller_id", seller.id)
      .eq("status", reservation.status)
      .select("id")
      .maybeSingle();
    if (updateError) throw new Error(updateError.message || "Não foi possível actualizar a encomenda.");
    if (!updatedReservation) throw new Error("A encomenda já foi actualizada. Actualiza o painel e tenta novamente.");
    return { ok: true, status: data.status };
  });

export const saveSellerPaymentSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({
      paymentMethods: z.array(z.enum(["keche", "iban", "express"])).max(3),
    }).parse(data),
  )
  .handler(async ({ data, context }) => {
    const seller = await getSellerContext(context.supabase, context.userId);
    const methods = [...new Set(data.paymentMethods)];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Prefer the dedicated RPC: it performs the ownership check on the
    // database and writes the selection in one operation.
    const { data: savedMethods, error: rpcError } = await (supabaseAdmin as any).rpc(
      "save_seller_payment_methods",
      { _seller_id: seller.id, _methods: methods },
    );

    if (!rpcError && Array.isArray(savedMethods)) {
      return { ok: true, paymentMethods: savedMethods as string[] };
    }

    // Compatibility path: write directly to the dedicated table when the RPC
    // is not yet visible in the live PostgREST schema.
    const { error: tableDeleteError } = await (supabaseAdmin as any)
      .from("seller_payment_methods")
      .delete()
      .eq("seller_id", seller.id);
    const { error: tableInsertError } = tableDeleteError
      ? { error: tableDeleteError }
      : await (supabaseAdmin as any)
          .from("seller_payment_methods")
          .insert(methods.map((method) => ({ seller_id: seller.id, method })));

    if (!tableDeleteError && !tableInsertError) {
      return { ok: true, paymentMethods: methods };
    }

    // Final compatibility path for an older live schema without the dedicated
    // table. Keep the seller column synchronized when it exists.
    const { error } = await supabaseAdmin
      .from("sellers")
      .update({ payment_methods: methods })
      .eq("id", seller.id)
      .eq("user_id", context.userId);

    if (error && (
      error.code === "42703" ||
      error.code === "PGRST204" ||
      error.message?.includes("payment_methods")
    )) {
      const { error: legacyError } = await supabaseAdmin
        .from("sellers")
        .update({ payment_details: { methods } } as any)
        .eq("id", seller.id)
        .eq("user_id", context.userId);
      if (legacyError) {
        const messages = [rpcError?.message, tableInsertError?.message, tableDeleteError?.message, error.message, legacyError.message]
          .filter(Boolean)
          .join(" | ");
        throw new Error(messages || "Não foi possível guardar os métodos de pagamento.");
      }
      return { ok: true, paymentMethods: methods };
    }

    if (error) {
      throw new Error(error.message || rpcError?.message || tableInsertError?.message || "Não foi possível guardar os métodos de pagamento.");
    }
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
  .inputValidator((data: unknown) => updateProductInput.parse(data))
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
        delivery_location: data.deliveryLocation,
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
        .insert(data.imagePaths.map((url: string, i: number) => ({ product_id: data.id, url, position: i })));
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


const serviceRequestInput = z.object({
  serviceId: z.string().uuid(),
  buyerName: z.string().trim().min(2, "Indica o teu nome").max(120),
  buyerPhone: z.string().trim().min(6, "Indica um telefone válido").max(40),
  buyerAddress: z.string().trim().min(3, "Indica a morada/endereço").max(240),
  publicLandmarks: z.string().trim().max(240).default(""),
  paymentMethod: z.enum(["keche", "iban", "express"]),
  preferredDate: z.string().trim().regex(/^\\d{4}-\\d{2}-\\d{2}$/, "Indica uma data válida").nullable().default(null),
  preferredTime: z.string().trim().max(80).default(""),
  notes: z.string().trim().max(1000).default(""),
});

export const requestService = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => serviceRequestInput.parse(data))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: requestId, error } = await (supabaseAdmin as any).rpc("request_service", {
      _service_id: data.serviceId,
      _buyer_name: data.buyerName,
      _buyer_phone: data.buyerPhone,
      _buyer_address: data.buyerAddress,
      _public_landmarks: data.publicLandmarks,
      _payment_method: data.paymentMethod,
      _preferred_date: data.preferredDate,
      _preferred_time: data.preferredTime,
      _notes: data.notes,
    });
    if (error) {
      throw new Error(error.message || "Não foi possível enviar o pedido de serviço.");
    }
    if (typeof requestId !== "string") {
      throw new Error("O pedido de serviço não foi confirmado pelo sistema.");
    }
    return { id: requestId };
  });


const publicServicePaymentMethodsInput = z.object({
  sellerIds: z.array(z.string().uuid()).max(100),
});

export const getPublicServicePaymentMethods = createServerFn({ method: "GET" })
  .inputValidator((data: unknown) => publicServicePaymentMethodsInput.parse(data))
  .handler(async ({ data }) => {
    if (data.sellerIds.length === 0) return [];
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: approvedServices, error: servicesError } = await supabaseAdmin
      .from("services")
      .select("seller_id")
      .in("seller_id", data.sellerIds)
      .eq("status", "aprovado");
    if (servicesError) throw new Error(servicesError.message);

    const approvedSellerIds = [...new Set((approvedServices ?? []).map((row) => row.seller_id))];
    if (approvedSellerIds.length === 0) return [];

    const { data: methods, error } = await (supabaseAdmin as any)
      .from("seller_payment_methods")
      .select("seller_id, method")
      .in("seller_id", approvedSellerIds)
      .order("method");
    if (error) throw new Error(error.message);
    return (methods ?? []).filter(
      (row: any) => row && typeof row.seller_id === "string" && typeof row.method === "string",
    );
  });
