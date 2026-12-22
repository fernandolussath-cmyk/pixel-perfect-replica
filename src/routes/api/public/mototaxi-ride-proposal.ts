import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiHandlers, apiPost } from "@/lib/api-route";
import { respondToMototaxiFareProposal } from "@/lib/mototaxi.functions";

export const Route = createFileRoute("/api/public/mototaxi-ride-proposal")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "respondRideProposal",
        summary: "Accept or refuse the price a driver proposed for a ride.",
        input: z.object({ requestId: z.uuid(), token: z.uuid(), accept: z.boolean() }),
        output: z.object({ accepted: z.boolean(), fareKz: z.number().nullable() }),
        handler: async ({ input }) => {
          const result = await fromSite(() => respondToMototaxiFareProposal({ data: input }));
          return { accepted: result.accepted, fareKz: result.fareKz };
        },
      }),
    ),
  },
});
