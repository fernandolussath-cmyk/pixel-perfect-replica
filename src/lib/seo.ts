import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";

export const SITE_URL = "https://bazardo-bieang.lovable.app";
export const SITE_NAME = "Bazar do Bié";

/** Meta + canonical for an indexable public page. */
export function seoHead(opts: { path: string; title: string; description: string; type?: string }) {
  const url = SITE_URL + opts.path;
  return {
    meta: [
      { title: opts.title },
      { name: "description", content: opts.description },
      { property: "og:title", content: opts.title },
      { property: "og:description", content: opts.description },
      { property: "og:type", content: opts.type ?? "website" },
      { property: "og:url", content: url },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:locale", content: "pt_AO" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: opts.title },
      { name: "twitter:description", content: opts.description },
    ],
    links: [{ rel: "canonical", href: url }],
  };
}

export const NOINDEX = { name: "robots", content: "noindex,nofollow" } as const;

export function publicSupabase() {
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient<Database>(process.env["SUPABASE_URL"]!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const h = new Headers(init?.headers);
        if (key.startsWith("sb_") && h.get("Authorization") === `Bearer ${key}`) h.delete("Authorization");
        h.set("apikey", key);
        return fetch(input, { ...init, headers: h });
      },
    },
  });
}

const clip = (s: string | null | undefined, n: number) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
};

/** Public, non-personal product data for SEO (no phone, address or delivery point). */
export const getProductSeo = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    if (!z.string().uuid().safeParse(data.id).success) return null;
    try {
      const { data: p } = await publicSupabase()
        .from("products")
        .select("id,name,description,price,status,condition,location,categories(name),sellers(store_name,full_name)")
        .eq("id", data.id)
        .in("status", ["aprovado", "vendido"])
        .maybeSingle();
      if (!p) return null;
      const s = (p as any).sellers;
      return {
        id: p.id,
        name: clip(p.name, 90),
        description: clip(p.description, 155),
        price: Number(p.price ?? 0),
        status: p.status as string,
        condition: p.condition as string,
        location: clip(p.location, 60),
        category: ((p as any).categories?.name as string | undefined) ?? null,
        seller: (s?.store_name || s?.full_name || null) as string | null,
      };
    } catch {
      return null;
    }
  });

export const getSellerSeo = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ id: z.string() }).parse(d))
  .handler(async ({ data }) => {
    if (!z.string().uuid().safeParse(data.id).success) return null;
    try {
      const { data: s } = await publicSupabase()
        .from("sellers")
        .select("id,store_name,full_name,municipality")
        .eq("id", data.id)
        .maybeSingle();
      if (!s) return null;
      return { id: s.id, name: clip(s.store_name || s.full_name, 80), municipality: clip(s.municipality, 40) };
    } catch {
      return null;
    }
  });
