import { createFileRoute } from "@tanstack/react-router";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EVENT_TYPES = new Set(["product_view", "category_select", "cart_add"]);

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export const Route = createFileRoute("/api/public/recommendation-events")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const visitorId = new URL(request.url).searchParams.get("visitorId") ?? "";
        if (!UUID_RE.test(visitorId)) return json({ events: [] });
        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const db = supabaseAdmin as any;
          const { data, error } = await db
            .from("anonymous_recommendation_events")
            .select("event_type, product_id, category_slug, created_at")
            .eq("visitor_id", visitorId)
            .gte("created_at", new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString())
            .order("created_at", { ascending: false })
            .limit(100);
          if (error) throw error;
          return json({ events: data ?? [] });
        } catch (error) {
          console.error("[recommendations] Could not load anonymous history", error);
          return json({ events: [] });
        }
      },
      POST: async ({ request }) => {
        let body: Record<string, unknown>;
        try {
          body = await request.json() as Record<string, unknown>;
        } catch {
          return json({ error: "Invalid JSON" }, 400);
        }

        const visitorId = typeof body.visitorId === "string" ? body.visitorId : "";
        const eventType = typeof body.event_type === "string" ? body.event_type : "";
        const productId = body.product_id === null || body.product_id === undefined ? null : String(body.product_id);
        const categorySlug = body.category_slug === null || body.category_slug === undefined ? null : String(body.category_slug);

        if (!UUID_RE.test(visitorId) || !EVENT_TYPES.has(eventType)) return json({ error: "Invalid event" }, 400);
        if (productId && !UUID_RE.test(productId)) return json({ error: "Invalid product" }, 400);
        if (categorySlug && !/^[a-z0-9][a-z0-9-]{0,79}$/i.test(categorySlug)) return json({ error: "Invalid category" }, 400);
        if (eventType === "product_view" && !productId) return json({ error: "Product is required" }, 400);
        if (eventType === "category_select" && !categorySlug) return json({ error: "Category is required" }, 400);

        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const db = supabaseAdmin as any;
          const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
          const { count, error: countError } = await db
            .from("anonymous_recommendation_events")
            .select("id", { count: "exact", head: true })
            .eq("visitor_id", visitorId)
            .gte("created_at", since);
          if (countError) throw countError;
          if ((count ?? 0) >= 200) return json({ error: "Daily event limit reached" }, 429);

          const { error } = await db.from("anonymous_recommendation_events").insert({
            visitor_id: visitorId,
            event_type: eventType,
            product_id: productId,
            category_slug: categorySlug,
          });
          if (error) throw error;
          return json({ accepted: true }, 202);
        } catch (error) {
          console.error("[recommendations] Could not store anonymous event", error);
          return json({ error: "Recommendation history temporarily unavailable" }, 503);
        }
      },
    },
  },
});
