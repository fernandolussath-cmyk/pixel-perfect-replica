import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";

const MCP_VERSION = "2025-06-18";
const SERVER_INFO = { name: "bazar-do-bie", version: "1.0.0" };

type JsonRpcRequest = {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
};

type ProductRow = {
  id: string;
  seller_id: string;
  category_id: string | null;
  name: string;
  description: string;
  price: number | string;
  quantity: number;
  location: string;
  delivery_location?: string;
  condition: string;
  status: string;
  created_at: string;
};

function jsonRpc(id: string | number | null | undefined, result: unknown, status = 200) {
  return Response.json(
    { jsonrpc: "2.0", id: id ?? null, result },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function jsonRpcError(
  id: string | number | null | undefined,
  code: number,
  message: string,
  status = 200,
) {
  return Response.json(
    { jsonrpc: "2.0", id: id ?? null, error: { code, message } },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function cors(response: Response) {
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", "*");
  headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type, Accept, MCP-Protocol-Version");
  headers.set("Access-Control-Expose-Headers", "MCP-Protocol-Version");
  headers.set("MCP-Protocol-Version", MCP_VERSION);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function getPublicDatabaseClient() {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("A ligação ao backend gerido pelo Lovable não está configurada.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function toolDefinitions() {
  return [
    {
      name: "search_products",
      description:
        "Pesquisa produtos publicados e disponíveis no Bazar do Bié. Devolve apenas informação pública: nome, descrição, preço, quantidade, localização, categoria e vendedor.",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Nome ou palavras da descrição do produto." },
          municipality: { type: "string", description: "Município ou localidade a filtrar." },
          category: { type: "string", description: "Nome da categoria." },
          limit: { type: "integer", minimum: 1, maximum: 20, default: 10 },
        },
        additionalProperties: false,
      },
      securitySchemes: [{ type: "noauth" }],
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    {
      name: "get_product",
      description: "Consulta os detalhes públicos de um produto publicado no Bazar do Bié pelo seu identificador.",
      inputSchema: {
        type: "object",
        properties: { product_id: { type: "string", description: "UUID do produto." } },
        required: ["product_id"],
        additionalProperties: false,
      },
      securitySchemes: [{ type: "noauth" }],
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    {
      name: "list_categories",
      description: "Lista as categorias activas de produtos do Bazar do Bié.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      securitySchemes: [{ type: "noauth" }],
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    {
      name: "get_seller",
      description: "Consulta informação pública de uma loja/vendedor pelo identificador. Não devolve telefone, email ou dados privados.",
      inputSchema: {
        type: "object",
        properties: { seller_id: { type: "string", description: "UUID do vendedor." } },
        required: ["seller_id"],
        additionalProperties: false,
      },
      securitySchemes: [{ type: "noauth" }],
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
  ];
}

function textResult(value: unknown) {
  const text = JSON.stringify(value, null, 2);
  return { content: [{ type: "text", text }], structuredContent: value, isError: false };
}

function validUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function callTool(name: string, rawArgs: unknown) {
  const args = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
    ? (rawArgs as Record<string, unknown>)
    : {};
  const db = getPublicDatabaseClient();

  if (name === "list_categories") {
    const { data, error } = await db
      .from("categories")
      .select("id,name,slug,description")
      .eq("active", true)
      .order("position", { ascending: true });
    if (error) throw new Error(error.message);
    return textResult(data ?? []);
  }

  if (name === "search_products") {
    const query = typeof args["query"] === "string" ? args["query"].trim().replace(/[^\\p{L}\\p{N}\\s_-]/gu, " ").slice(0, 100) : "";
    const municipality = typeof args["municipality"] === "string" ? args["municipality"].trim().replace(/[%_,.()]/g, " ").slice(0, 100) : "";
    const category = typeof args["category"] === "string" ? args["category"].trim().replace(/[%_,.()]/g, " ").slice(0, 80) : "";
    const limit = typeof args["limit"] === "number" && Number.isInteger(args["limit"])
      ? Math.max(1, Math.min(20, args["limit"]))
      : 10;

    let categoryId: string | null = null;
    if (category) {
      const { data: categoryRow, error: categoryError } = await db
        .from("categories")
        .select("id")
        .eq("active", true)
        .ilike("name", category)
        .maybeSingle();
      if (categoryError) throw new Error(categoryError.message);
      if (!categoryRow) return textResult([]);
      categoryId = categoryRow.id;
    }

    let request = db
      .from("products")
      .select("id,seller_id,category_id,name,description,price,quantity,location,delivery_location,condition,status,created_at")
      .eq("status", "aprovado")
      .eq("is_demo", false)
      .gt("quantity", 0)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (query) request = request.or(`name.ilike.%${query}%,description.ilike.%${query}%`);
    if (municipality) request = request.ilike("location", `%${municipality}%`);
    if (categoryId) request = request.eq("category_id", categoryId);

    const { data: products, error } = await request;
    if (error) throw new Error(error.message);
    const rows = (products ?? []) as ProductRow[];
    if (!rows.length) return textResult([]);

    const sellerIds = [...new Set(rows.map((row) => row.seller_id))];
    const categoryIds = [...new Set(rows.map((row) => row.category_id).filter((id): id is string => Boolean(id)))];
    const productIds = rows.map((row) => row.id);
    const [sellersResult, categoriesResult, imagesResult] = await Promise.all([
      db.from("sellers").select("id,full_name,store_name,municipality").in("id", sellerIds),
      categoryIds.length
        ? db.from("categories").select("id,name").in("id", categoryIds)
        : Promise.resolve({ data: [], error: null }),
      db.from("product_images").select("product_id,url,position").in("product_id", productIds).order("position", { ascending: true }),
    ]);
    if (sellersResult.error) throw new Error(sellersResult.error.message);
    if (categoriesResult.error) throw new Error(categoriesResult.error.message);
    if (imagesResult.error) throw new Error(imagesResult.error.message);

    const sellers = new Map((sellersResult.data ?? []).map((seller) => [seller.id, seller]));
    const categories = new Map((categoriesResult.data ?? []).map((item) => [item.id, item.name]));
    const images = new Map<string, string[]>();
    for (const image of imagesResult.data ?? []) {
      const current = images.get(image.product_id) ?? [];
      if (current.length < 5) current.push(image.url);
      images.set(image.product_id, current);
    }

    return textResult(rows.map((row) => ({
      id: row.id,
      name: row.name,
      description: row.description,
      price_kz: Number(row.price),
      quantity_available: row.quantity,
      location: row.location,
      delivery_location: row.delivery_location ?? "",
      condition: row.condition,
      category: row.category_id ? categories.get(row.category_id) ?? null : null,
      seller: (() => {
        const seller = sellers.get(row.seller_id);
        return seller ? {
          id: seller.id,
          name: seller.store_name || seller.full_name,
          municipality: seller.municipality,
        } : null;
      })(),
      images: images.get(row.id) ?? [],
      published_at: row.created_at,
    })));
  }

  if (name === "get_product") {
    if (!validUuid(args["product_id"])) throw new Error("Indica um identificador UUID válido para o produto.");
    const { data: product, error } = await db
      .from("products")
      .select("id,seller_id,category_id,name,description,price,quantity,location,delivery_location,condition,status,created_at")
      .eq("id", args["product_id"])
      .eq("status", "aprovado")
      .eq("is_demo", false)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!product) throw new Error("Produto não encontrado ou não está publicado.");
    const [sellerResult, categoryResult, imagesResult] = await Promise.all([
      db.from("sellers").select("id,full_name,store_name,municipality").eq("id", product.seller_id).maybeSingle(),
      product.category_id
        ? db.from("categories").select("id,name").eq("id", product.category_id).maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      db.from("product_images").select("url,position").eq("product_id", product.id).order("position", { ascending: true }),
    ]);
    if (sellerResult.error) throw new Error(sellerResult.error.message);
    if (categoryResult.error) throw new Error(categoryResult.error.message);
    if (imagesResult.error) throw new Error(imagesResult.error.message);
    const seller = sellerResult.data;
    return textResult({
      ...product,
      price_kz: Number(product.price),
      category: categoryResult.data?.name ?? null,
      seller: seller ? {
        id: seller.id,
        name: seller.store_name || seller.full_name,
        municipality: seller.municipality,
      } : null,
      images: (imagesResult.data ?? []).map((image) => image.url),
    });
  }

  if (name === "get_seller") {
    if (!validUuid(args["seller_id"])) throw new Error("Indica um identificador UUID válido para o vendedor.");
    const { data: seller, error } = await db
      .from("sellers")
      .select("id,full_name,store_name,municipality,logo_url,account_status")
      .eq("id", args["seller_id"])
      .eq("account_status", "ativa")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!seller) throw new Error("Vendedor não encontrado ou indisponível.");
    return textResult({
      id: seller.id,
      name: seller.store_name || seller.full_name,
      municipality: seller.municipality,
      logo_url: seller.logo_url,
    });
  }

  throw new Error(`Ferramenta desconhecida: ${name}`);
}

async function handleMcp(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }
  if (request.method !== "POST") {
    return new Response("Este endpoint MCP aceita pedidos POST.", {
      status: 405,
      headers: { Allow: "POST, OPTIONS" },
    });
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return jsonRpcError(null, -32600, "Content-Type deve ser application/json.", 415);
  }

  let body: JsonRpcRequest;
  try {
    body = await request.json() as JsonRpcRequest;
  } catch {
    return jsonRpcError(null, -32700, "JSON inválido.", 400);
  }

  if (body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return jsonRpcError(body.id, -32600, "Pedido JSON-RPC inválido.", 400);
  }

  // MCP notifications do not receive a JSON-RPC response.
  if (body.id === undefined && body.method.startsWith("notifications/")) {
    return new Response(null, { status: 202 });
  }

  if (body.method === "initialize") {
    const requested = body.params?.["protocolVersion"];
    const supported = [MCP_VERSION, "2024-11-05"];
    const protocolVersion = typeof requested === "string" && supported.includes(requested)
      ? requested
      : MCP_VERSION;
    return jsonRpc(body.id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: SERVER_INFO,
      instructions:
        "Bazar do Bié: marketplace angolano. Esta ligação disponibiliza apenas consultas públicas e de leitura. Não permite criar anúncios, alterar encomendas, aceder a contas, nem consultar dados privados.",
    });
  }

  if (body.method === "ping") return jsonRpc(body.id, {});
  if (body.method === "tools/list") {
    return jsonRpc(body.id, { tools: toolDefinitions() });
  }
  if (body.method === "tools/call") {
    const name = body.params?.["name"];
    if (typeof name !== "string") return jsonRpcError(body.id, -32602, "Nome da ferramenta em falta.");
    try {
      return jsonRpc(body.id, await callTool(name, body.params?.["arguments"]));
    } catch (error) {
      return jsonRpc(body.id, {
        content: [{ type: "text", text: error instanceof Error ? error.message : "Erro interno." }],
        isError: true,
      });
    }
  }

  return jsonRpcError(body.id, -32601, `Método não suportado: ${body.method}`);
}

export const Route = createFileRoute("/api/mcp")({
  server: {
    handlers: {
      POST: async ({ request }) => cors(await handleMcp(request)),
      OPTIONS: async ({ request }) => cors(await handleMcp(request)),
    },
  },
});
