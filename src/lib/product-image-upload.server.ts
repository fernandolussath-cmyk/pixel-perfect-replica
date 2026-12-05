import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const objectNameSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i);

export async function handleProductImageUpload(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  const allowed = !origin || origin === new URL(request.url).origin ||
    origin === "https://bazardobie.shop" || origin === "https://www.bazardobie.shop";
  const headers = new Headers({ "Cache-Control": "no-store", "Vary": "Origin" });
  if (origin && allowed) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
  }
  const json = (body: Record<string, unknown>, status = 200) => Response.json(body, { status, headers });
  if (!allowed) return json({ error: "Origem do pedido não autorizada." }, 403);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  try {
    const authorization = request.headers.get("authorization") ?? "";
    if (!authorization.startsWith("Bearer ")) return json({ error: "Sessão inválida. Inicia sessão novamente." }, 401);
    const token = authorization.slice(7).trim();
    if (!token || token.split(".").length !== 3) return json({ error: "Sessão inválida. Inicia sessão novamente." }, 401);
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) return json({ error: "O serviço de armazenamento não está configurado." }, 503);
    const client = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: auth, error: authError } = await client.auth.getUser(token);
    if (authError || !auth.user) return json({ error: "Sessão expirada. Inicia sessão novamente." }, 401);
    const userId = auth.user.id;
    const { data: seller, error: sellerError } = await client.from("sellers")
      .select("id,can_publish,account_status").eq("user_id", userId).maybeSingle();
    if (sellerError) return json({ error: "Não foi possível validar a conta do vendedor." }, 500);
    if (!seller?.can_publish || seller.account_status !== "ativa") return json({ error: "A tua conta não está autorizada a publicar produtos." }, 403);

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return json({ error: "Não foi recebida nenhuma fotografia válida." }, 400);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) return json({ error: "Formato inválido. Use JPG, PNG ou WEBP." }, 415);
    if (file.size < 1 || file.size > 5 * 1024 * 1024) return json({ error: "A imagem deve ter no máximo 5 MB." }, 413);
    const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
    const name = objectNameSchema.safeParse(form.get("objectName") ?? `${crypto.randomUUID()}.${extension}`);
    if (!name.success || !name.data.endsWith(`.${extension}`)) return json({ error: "Nome da fotografia inválido." }, 400);
    const path = `${userId}/${name.data}`;

    // The owner and seller eligibility were verified through the user's RLS
    // client before this existing privileged upload channel is accessed.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.storage.from("product-images").upload(path, file, {
      contentType: file.type, upsert: false, cacheControl: "31536000",
    });
    if (error) {
      console.error("[product-image-upload] storage failure:", error.message);
      return json({ error: "O armazenamento recusou a fotografia. Tenta novamente." }, 502);
    }
    return json({ path });
  } catch (error) {
    console.error("[product-image-upload] unexpected failure:", error instanceof Error ? error.message : "unknown");
    return json({ error: "Falha interna ao carregar a fotografia. Tenta novamente." }, 500);
  }
}