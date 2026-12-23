import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiHandlers, apiPost } from "@/lib/api-route";
import { advanceMototaxiRide } from "@/lib/mototaxi.functions";

export const Route = createFileRoute("/api/public/driver-ride-step")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "advanceDriverRide",
        summary: "Record the next step of the driver's ride in progress: on the way, arrived, started, completed.",
        input: z.object({ requestId: z.uuid(), nextStatus: z.enum(["a_caminho", "chegou_passageiro", "em_viagem", "concluida"]) }),
        output: z.object({ status: z.string() }),
        handler: async ({ input }) => {
          const result = await fromSite(() => advanceMototaxiRide({ data: input }));
          return { status: result.status };
        },
      }),
    ),
  },
});
