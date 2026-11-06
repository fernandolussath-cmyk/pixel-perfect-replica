import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const BUCKET = "product-images";
const SIGNED_URL_TTL_SECONDS = 60 * 60;

/**
 * Product images live in a private Storage bucket. Generate temporary signed
 * URLs in one request instead of public URLs, which cannot serve private files.
 * Legacy absolute and data URLs remain supported.
 */
function normalizeObjectPath(value: string): string {
  return value
    .trim()
    .replace(/^\/+/, "")
    .replace(new RegExp("^" + BUCKET + "/"), "");
}

export function useSignedImageUrls(paths: string[]) {
  const uniquePaths = [...new Set(paths.map((path) => path.trim()).filter(Boolean))];
  const key = uniquePaths.join("|");

  return useQuery({
    queryKey: ["product-image-urls", key],
    enabled: uniquePaths.length > 0,
    staleTime: 1000 * 60 * 50,
    queryFn: async () => {
      const map: Record<string, string> = {};
      const objectPaths: string[] = [];
      const originalByObjectPath = new Map<string, string>();

      for (const original of uniquePaths) {
        if (/^https?:\/\//i.test(original) || original.startsWith("data:")) {
          map[original] = original;
          continue;
        }

        const objectPath = normalizeObjectPath(original);
        objectPaths.push(objectPath);
        originalByObjectPath.set(objectPath, original);
      }

      if (objectPaths.length === 0) return map;

      const { data, error } = await supabase.storage
        .from(BUCKET)
        .createSignedUrls(objectPaths, SIGNED_URL_TTL_SECONDS);

      if (error) throw error;

      for (const item of data ?? []) {
        if (item.signedUrl && item.path) {
          const original = originalByObjectPath.get(item.path);
          if (original) map[original] = item.signedUrl;
        }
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
