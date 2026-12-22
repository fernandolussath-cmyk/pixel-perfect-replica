import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { trackPublicOrder } from "@/lib/seller.functions";

export const Route = createFileRoute("/api/public/order-tracking")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "trackOrder",
        summary: "An order's state, for whoever holds its tracking code and the phone number used at checkout.",
        public: true,
        input: z.object({ trackingCode: z.string().trim().min(4).max(40), buyerPhone: z.string().trim().min(6).max(40) }),
        output: z.object({
          trackingCode: z.string(),
          productName: z.string(),
          status: z.string(),
          createdAt: z.string(),
          history: z.array(z.object({ status: z.string(), createdAt: z.string() })),
        }),
        handler: async ({ input }) => fromSite(() => trackPublicOrder({ data: input })),
      }),
    ),
  },
});
