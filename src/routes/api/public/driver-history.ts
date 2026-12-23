import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { listMyMototaxiHistory } from "@/lib/mototaxi.functions";

type Row = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : "");
const numberOrNull = (value: unknown) => (value === null || value === undefined || Number.isNaN(Number(value)) ? null : Number(value));

export const Route = createFileRoute("/api/public/driver-history")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listDriverHistory",
        summary: "A page of the driver's rides, newest first, optionally only one state.",
        input: z.object({
          page: z.number().int().min(0).max(100000),
          status: z.enum(["todas", "concluida", "cancelado", "recusado", "expirado", "ativas"]),
        }),
        output: z.object({
          rides: z.array(
            z.object({
              id: z.string(),
              passengerName: z.string(),
              pickupDescription: z.string(),
              destinationDescription: z.string(),
              fareKz: z.number().nullable(),
              commissionKz: z.number().nullable(),
              commissionStatus: z.string(),
              paymentMethod: z.string(),
              status: z.string(),
              createdAt: z.string(),
            }),
          ),
          total: z.number(),
          pageSize: z.number(),
        }),
        handler: async ({ input }) => {
          const result = await fromSite(() => listMyMototaxiHistory({ data: { page: input.page, pageSize: 20, status: input.status } }));
          return {
            rides: (result.rides as Row[]).map((row) => ({
              id: text(row["id"]),
              passengerName: text(row["passenger_name"]),
              pickupDescription: text(row["pickup_description"]),
              destinationDescription: text(row["destination_description"]),
              fareKz: numberOrNull(row["fare_estimate_kz"]),
              commissionKz: numberOrNull(row["commission_amount_kz"]),
              commissionStatus: text(row["commission_status"]),
              paymentMethod: text(row["payment_method"]),
              status: text(row["status"]),
              createdAt: text(row["created_at"]),
            })),
            total: Number(result.total ?? 0),
            pageSize: Number(result.pageSize ?? 20),
          };
        },
      }),
    ),
  },
});
