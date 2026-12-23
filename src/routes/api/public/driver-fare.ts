import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiHandlers, apiPost } from "@/lib/api-route";
import { proposeMototaxiFare } from "@/lib/mototaxi.functions";

export const Route = createFileRoute("/api/public/driver-fare")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "proposeDriverFare",
        summary: "Propose a price for a ride request that has no calculated fare; the passenger then accepts or refuses.",
        input: z.object({ requestId: z.uuid(), fareKz: z.number().int().min(100).max(10_000_000) }),
        output: z.object({ fareKz: z.number() }),
        handler: async ({ input }) => {
          const result = await fromSite(() => proposeMototaxiFare({ data: input }));
          return { fareKz: result.fareKz };
        },
      }),
    ),
  },
});
