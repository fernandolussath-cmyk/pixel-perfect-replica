import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiHandlers, apiPost } from "@/lib/api-route";
import { updateDriverLocation } from "@/lib/mototaxi.functions";

export const Route = createFileRoute("/api/public/driver-location")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "shareDriverLocation",
        summary: "Record the available driver's current position so nearby passengers can find them.",
        input: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
        output: z.object({ recordedAt: z.string() }),
        handler: async ({ input }) => {
          const result = await fromSite(() => updateDriverLocation({ data: input }));
          return { recordedAt: result.recordedAt };
        },
      }),
    ),
  },
});
