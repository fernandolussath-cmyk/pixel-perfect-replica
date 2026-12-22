import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { createExternalExpressDelivery } from "@/lib/express.functions";

export const Route = createFileRoute("/api/public/express")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getExpressPrices",
        summary: "The estimated price of a Bazar do Bié Express delivery.",
        public: true,
        output: z.object({ estimatedPrice: z.number() }),
        handler: async ({ supabase }) => {
          const { data, error } = await (supabase as any).from("express_settings").select("base_price,additional_fee").eq("id", true).maybeSingle();
          if (error) throw error;
          return { estimatedPrice: Number(data?.base_price ?? 0) + Number(data?.additional_fee ?? 0) };
        },
      }),
      apiPost({
        name: "createExpressDelivery",
        summary: "Request an Express pickup and delivery; returns its tracking code.",
        input: z.object({
          senderName: z.string().trim().min(2).max(120),
          senderPhone: z.string().trim().min(6).max(40),
          pickupAddress: z.string().trim().min(3).max(240),
          pickupReference: z.string().trim().max(240).default(""),
          recipientName: z.string().trim().min(2).max(120),
          recipientPhone: z.string().trim().min(6).max(40),
          deliveryAddress: z.string().trim().min(3).max(240),
          deliveryReference: z.string().trim().max(240).default(""),
          packageType: z.string().trim().min(2).max(80),
          packageDescription: z.string().trim().max(500).default(""),
          packageQuantity: z.number().int().min(1).max(10000),
          notes: z.string().trim().max(1000).default(""),
        }),
        output: z.object({ trackingCode: z.string(), totalPrice: z.number().nullable() }),
        handler: async ({ input }) => {
          const row = await fromSite(() =>
            createExternalExpressDelivery({
              data: { ...input, packageWeight: "", packageSize: "", destinationZoneId: null, originZoneId: null, paymentMethod: "Pagamento no ato da entrega" },
            }),
          );
          return { trackingCode: String(row.tracking_code), totalPrice: row.total_price == null ? null : Number(row.total_price) };
        },
      }),
    ),
  },
});
