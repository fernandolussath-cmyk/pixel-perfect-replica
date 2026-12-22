import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/catalog-options")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getCatalogOptions",
        summary: "Product categories and the delivery places a buyer can choose.",
        public: true,
        output: z.object({
          categories: z.array(z.object({ slug: z.string(), name: z.string() })),
          places: z.array(z.object({ province: z.string(), municipality: z.string() })),
        }),
        handler: async ({ supabase }) => {
          const [categories, places] = await Promise.all([
            supabase.from("categories").select("slug,name").eq("active", true).order("name"),
            supabase.from("municipalities").select("name,province").eq("active", true).order("province").order("name").limit(1000),
          ]);
          if (categories.error) throw categories.error;
          if (places.error) throw places.error;
          return {
            categories: (categories.data ?? []).map((row) => ({ slug: row.slug, name: row.name })),
            places: (places.data ?? []).map((row) => ({ province: row.province, municipality: row.name })),
          };
        },
      }),
    ),
  },
});
