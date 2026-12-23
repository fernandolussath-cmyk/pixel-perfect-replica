import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiHandlers, apiPost } from "@/lib/api-route";
import { setDriverAvailability } from "@/lib/mototaxi.functions";

export const Route = createFileRoute("/api/public/driver-availability")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "setDriverAvailable",
        summary: "Turn the approved driver's availability for ride requests on or off.",
        input: z.object({ available: z.boolean() }),
        output: z.object({ available: z.boolean() }),
        handler: async ({ input }) => {
          await fromSite(() => setDriverAvailability({ data: input }));
          return { available: input.available };
        },
      }),
    ),
  },
});
