import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function json(body: Record<string, unknown>, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export const Route = createFileRoute("/api/private/product-image")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const authorization = request.headers.get("authorization") ?? "";
          if (!authorization.startsWith("Bearer ")) {
            return json({ error: "Sessão inválida. Inicia sessão novamente." }, 401);
          }

          const token = authorization.slice(7).trim();
          if (!token || token.split(".").length !== 3) {
            return json({ error: "Sessão inválida. Inicia sessão novamente." }, 401);
          }

          const url = process.env["SUPABASE_URL"];
          const publishableKey = process.env["SUPABASE_PUBLISHABLE_KEY"];
          if (!url || !publishableKey) {
            console.error("[product-image-upload] Supabase environment is not configured");
            return json({ error: "O serviço de armazenamento não está configurado." }, 503);
          }

          const authClient = createClient(url, publishableKey, {
            auth: { persistSession: false, autoRefreshToken: false },
          });
          const { data: claims, error: authError } = await authClient.auth.getClaims(token);
          const userId = claims?.claims?.sub;
          if (authError || typeof userId !== "string") {
            return json({ error: "Sessão expirada. Inicia sessão novamente." }, 401);
          }

          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data: seller, error: sellerError } = await supabaseAdmin
            .from("sellers")
            .select("id,can_publish,account_status")
            .eq("user_id", userId)
            .maybeSingle();

          if (sellerError) {
            console.error("[product-image-upload] seller lookup failed:", sellerError.message);
            return json({ error: "Não foi possível validar a conta do vendedor." }, 500);
          }
          if (!seller || !seller.can_publish || seller.account_status !== "active") {
            return json({ error: "A tua conta não está autorizada a publicar produtos." }, 403);
          }

          const form = await request.formData();
          const file = form.get("file");
          if (!(file instanceof File)) {
            return json({ error: "Não foi recebida nenhuma fotografia válida." }, 400);
          }
          if (!ALLOWED_TYPES.has(file.type)) {
            return json({ error: "Formato inválido. Use JPG, PNG ou WEBP." }, 415);
          }
          if (file.size < 1 || file.size > MAX_IMAGE_BYTES) {
            return json({ error: "A imagem deve ter no máximo 5 MB." }, 413);
          }

          const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
          const path = `${userId}/${crypto.randomUUID()}.${extension}`;
          const { error: uploadError } = await supabaseAdmin.storage
            .from("product-images")
            .upload(path, file, {
              contentType: file.type,
              upsert: false,
              cacheControl: "31536000",
            });

          if (uploadError) {
            console.error("[product-image-upload] storage upload failed:", uploadError.message);
            return json({ error: "O armazenamento recusou a fotografia. Verifica o formato e tenta novamente." }, 502);
          }

          return json({ path });
        } catch (error) {
          console.error("[product-image-upload] unexpected failure:", error instanceof Error ? error.message : "unknown");
          return json({ error: "Falha interna ao carregar a fotografia. Tenta novamente." }, 500);
        }
      },
    },
  },
});
