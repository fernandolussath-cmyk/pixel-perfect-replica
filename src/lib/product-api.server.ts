import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";

const PRODUCT_IMAGE_BUCKET = "product-images";
const SIGNED_URL_TTL_SECONDS = 60 * 60;

export async function signApprovedProductImages(
  supabase: SupabaseClient<Database>,
  originals: string[],
): Promise<Map<string, string | null>> {
  const resolved = new Map<string, string | null>();
  const paths = new Set<string>();
  const originalsByPath = new Map<string, string[]>();

  for (const original of originals) {
    const value = original.trim();
    if (!value) {
      resolved.set(original, null);
      continue;
    }
    if (/^https?:\/\//i.test(value) || value.startsWith("data:")) {
      resolved.set(original, value);
      continue;
    }

    const path = value.replace(/^\/+/, "").replace(/^product-images\//, "");
    if (!path) {
      resolved.set(original, null);
      continue;
    }
    paths.add(path);
    const entries = originalsByPath.get(path) ?? [];
    entries.push(original);
    originalsByPath.set(path, entries);
  }

  if (paths.size === 0) return resolved;

  const { data, error } = await supabase.storage
    .from(PRODUCT_IMAGE_BUCKET)
    .createSignedUrls([...paths], SIGNED_URL_TTL_SECONDS);

  if (error) {
    console.warn("Could not sign approved product images", error);
    for (const original of originals) {
      if (!resolved.has(original)) resolved.set(original, null);
    }
    return resolved;
  }

  for (const item of data ?? []) {
    const originalEntries = item.path ? originalsByPath.get(item.path) : undefined;
    if (!originalEntries) continue;
    for (const original of originalEntries) {
      resolved.set(original, item.signedUrl ?? null);
    }
  }

  for (const original of originals) {
    if (!resolved.has(original)) resolved.set(original, null);
  }
  return resolved;
}