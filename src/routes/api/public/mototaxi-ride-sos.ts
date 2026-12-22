import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiHandlers, apiPost } from "@/lib/api-route";
import { createMototaxiEmergencyAlert } from "@/lib/mototaxi.functions";

export const Route = createFileRoute("/api/public/mototaxi-ride-sos")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "sendRideEmergency",
        summary: "Record a passenger's SOS alert for an accepted, active ride.",
        input: z.object({
          requestId: z.uuid(),
          latitude: z.number().min(-90).max(90).optional(),
          longitude: z.number().min(-180).max(180).optional(),
        }),
        output: z.object({ recorded: z.boolean() }),
        handler: async ({ input }) => {
          const hasPosition = input.latitude !== undefined && input.longitude !== undefined;
          const result = await fromSite(() =>
            createMototaxiEmergencyAlert({
              data: {
                requestId: input.requestId,
                actor: "passageiro",
                ...(hasPosition ? { latitude: input.latitude as number, longitude: input.longitude as number } : {}),
              },
            }),
          );
          return { recorded: Boolean(result.alertRecorded) };
        },
      }),
    ),
  },
});
