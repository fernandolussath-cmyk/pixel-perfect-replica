import { createFileRoute } from "@tanstack/react-router";
import { SITE_URL, publicSupabase } from "@/lib/seo";

const STATIC_PATHS = ["/", "/pesquisa", "/servicos", "/alimentacao", "/express", "/mototaxi"];

// Build sitemap URLs only from the verified production origin, never from request hostnames.

const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async () => {
        const urls: { loc: string; lastmod?: string }[] = STATIC_PATHS.map((p) => ({ loc: new URL(p, SITE_URL).toString() }));
        try {
          const sb = publicSupabase();
          const sellerIds = new Set<string>();
          for (let from = 0; ; from += 1000) {
            const { data, error } = await sb
              .from("products")
              .select("id,seller_id,updated_at")
              .eq("status", "aprovado")
              .order("created_at", { ascending: false })
              .range(from, from + 999);
            if (error) throw error;
            for (const p of data ?? []) {
              urls.push({ loc: new URL(`/produto/${p.id}`, SITE_URL).toString(), ...(p.updated_at ? { lastmod: p.updated_at } : {}) });
              if (p.seller_id) sellerIds.add(p.seller_id);
            }
            if (!data || data.length < 1000) break;
          }
          for (const id of sellerIds) urls.push({ loc: new URL(`/vendedor/${id}`, SITE_URL).toString() });
        } catch (e) {
          console.error("[sitemap]", e);
          return new Response("Sitemap temporariamente indisponível", { status: 503 });
        }
        const xml =
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
          urls
            .map((u) => {
              const lastmod = u.lastmod && !Number.isNaN(Date.parse(u.lastmod)) ? `<lastmod>${new Date(u.lastmod).toISOString()}</lastmod>` : "";
              return `  <url><loc>${escapeXml(u.loc)}</loc>${lastmod}</url>`;
            })
            .join("\n") +
          `\n</urlset>\n`;
        return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "no-store, no-cache, must-revalidate" } });
      },
    },
  },
});
