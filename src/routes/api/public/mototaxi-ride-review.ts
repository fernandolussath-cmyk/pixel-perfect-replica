import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiHandlers, apiPost } from "@/lib/api-route";
import { submitMototaxiReview } from "@/lib/mototaxi.functions";

export const Route = createFileRoute("/api/public/mototaxi-ride-review")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "reviewRide",
        summary: "Rate the driver after a finished ride.",
        input: z.object({ requestId: z.uuid(), token: z.uuid(), rating: z.number().int().min(1).max(5), comment: z.string().trim().max(500).default("") }),
        output: z.object({ ok: z.boolean() }),
        handler: async ({ input }) => {
          await fromSite(() => submitMototaxiReview({ data: input }));
          return { ok: true };
        },
      }),
    ),
  },
});
