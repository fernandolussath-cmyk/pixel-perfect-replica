import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { searchMototaxiPlaces } from "@/lib/mototaxi.functions";

export const Route = createFileRoute("/api/public/mototaxi-places")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "searchRidePlaces",
        summary: "Places in Angola matching a text, for a ride's pickup or destination.",
        input: z.object({ query: z.string().trim().min(2).max(120) }),
        output: z.object({ places: z.array(z.object({ label: z.string(), lat: z.number(), lng: z.number(), category: z.string() })) }),
        handler: async ({ input }) => {
          const result = await fromSite(() => searchMototaxiPlaces({ data: { query: input.query, municipality: "Angola" } }));
          return { places: result.places };
        },
      }),
    ),
  },
});
