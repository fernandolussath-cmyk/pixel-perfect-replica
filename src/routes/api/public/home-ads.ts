import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { publicStorageUrl } from "@/lib/api-bridge.server";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/home-ads")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listHomeAds",
        summary: "The active advertising banners of the home page, in display order.",
        public: true,
        output: z.object({ ads: z.array(z.object({ id: z.string(), imageUrl: z.string() })) }),
        handler: async ({ supabase }) => {
          const { data, error } = await (supabase as any)
            .from("homepage_ads")
            .select("id,storage_path,position")
            .eq("active", true)
            .order("position", { ascending: true })
            .order("created_at", { ascending: true });
          if (error) throw error;
          return {
            ads: (data ?? []).flatMap((row: any) => {
              const imageUrl = publicStorageUrl("homepage-ads", row.storage_path);
              return imageUrl ? [{ id: String(row.id), imageUrl }] : [];
            }),
          };
        },
      }),
    ),
  },
});
