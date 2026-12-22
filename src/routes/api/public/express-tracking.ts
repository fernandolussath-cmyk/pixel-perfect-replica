import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/express-tracking")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "trackExpressDelivery",
        summary: "The state of an Express delivery, by its tracking code.",
        public: true,
        input: z.object({ trackingCode: z.string().trim().min(3).max(60) }),
        output: z.object({
          trackingCode: z.string(),
          status: z.string(),
          pickupAddress: z.string(),
          deliveryAddress: z.string(),
          history: z.array(z.object({ status: z.string(), at: z.string() })),
        }),
        handler: async ({ input, supabase }) => {
          const { data, error } = await (supabase as any).rpc("express_tracking", { _tracking_code: input.trackingCode });
          if (error) throw error;
          const row = Array.isArray(data) ? data[0] : data;
          if (!row) throw apiError(404, "Encomenda não encontrada.");
          const history = Array.isArray(row.history) ? (row.history as Record<string, unknown>[]) : [];
          return {
            trackingCode: String(row.tracking_code ?? input.trackingCode),
            status: String(row.delivery_status ?? ""),
            pickupAddress: String(row.pickup_address ?? ""),
            deliveryAddress: String(row.delivery_address ?? ""),
            history: history.map((entry) => ({
              status: String(entry["status"] ?? entry["delivery_status"] ?? ""),
              at: String(entry["created_at"] ?? entry["at"] ?? ""),
            })),
          };
        },
      }),
    ),
  },
});
