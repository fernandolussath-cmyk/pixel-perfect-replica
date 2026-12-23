import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { listMyMototaxiReports } from "@/lib/mototaxi.functions";

export const Route = createFileRoute("/api/public/driver-earnings")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getDriverEarnings",
        summary: "The driver's totals: completed rides, fares, and the platform commission owed, under review and paid.",
        output: z.object({
          completed: z.number(),
          fareKz: z.number(),
          commissionKz: z.number(),
          pendingCommissionKz: z.number(),
          reviewCommissionKz: z.number(),
          paidCommissionKz: z.number(),
        }),
        handler: async () => {
          const { totals } = await fromSite(() => listMyMototaxiReports());
          const sums = totals as Record<string, number | undefined>;
          return {
            completed: Number(sums["completed"] ?? 0),
            fareKz: Number(sums["fare"] ?? 0),
            commissionKz: Number(sums["commission"] ?? 0),
            pendingCommissionKz: Number(sums["pendingCommission"] ?? 0),
            reviewCommissionKz: Number(sums["reviewCommission"] ?? 0),
            paidCommissionKz: Number(sums["paidCommission"] ?? 0),
          };
        },
      }),
    ),
  },
});
