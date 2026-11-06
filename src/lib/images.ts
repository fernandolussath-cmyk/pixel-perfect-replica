import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const BUCKET = "product-images";

/**
 * Product images are stored in a public bucket. Resolve both legacy absolute
 * URLs and Storage object paths; do not request signed URLs for public assets.
 */
function resolveProductImage(value: string): string {
  const raw = value.trim();
  if (/^https?:\/\//i.test(raw) || raw.startsWith("data:")) return raw;

  const path = raw
    .replace(/^\/+/, "")
    .replace(new RegExp("^" + BUCKET + "/"), "");
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

export function useSignedImageUrls(paths: string[]) {
  const uniquePaths = [...new Set(paths.filter(Boolean))];
  const key = uniquePaths.join("|");

  return useQuery({
    queryKey: ["product-image-urls", key],
    enabled: uniquePaths.length > 0,
    staleTime: 1000 * 60 * 60,
    queryFn: async () => {
      const map: Record<string, string> = {};
      for (const path of uniquePaths) {
        map[path] = resolveProductImage(path);
      }
      return map;
    },
  });
}

export async function uploadProductImage(userId: string, file: File): Promise<string> {
  const allowed = ["image/jpeg", "image/png", "image/webp"];
  if (!allowed.includes(file.type)) {
    throw new Error("Formato inválido. Use JPG, PNG ou WEBP.");
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("A imagem é demasiado grande (máximo 5 MB).");
  }
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;
  return path;
}

export async function uploadPaymentProof(userId: string, file: File): Promise<string> {
  const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
  if (!allowed.includes(file.type)) {
    throw new Error("Formato inválido. Use JPG, PNG, WEBP ou PDF.");
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("O ficheiro é demasiado grande (máximo 5 MB).");
  }
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("payment-proofs").upload(path, file, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;
  return path;
}

export async function signedProofUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from("payment-proofs").createSignedUrl(path, 60 * 10);
  if (error) return null;
  return data?.signedUrl ?? null;
}
