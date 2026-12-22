import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiGet, apiHandlers, apiPut } from "@/lib/api-route";
import { getMyPassengerProfile, saveMyPassengerProfile } from "@/lib/mototaxi.functions";

const Passenger = z.object({
  fullName: z.string(),
  phone: z.string(),
  biNumber: z.string(),
  province: z.string(),
  municipality: z.string(),
  biStatus: z.string(),
});

type Row = { full_name?: string | null; phone?: string | null; bi_number?: string | null; province?: string | null; municipality?: string | null; bi_status?: string | null };
const toPassenger = (row: Row) => ({
  fullName: row.full_name ?? "",
  phone: row.phone ?? "",
  biNumber: row.bi_number ?? "",
  province: row.province ?? "",
  municipality: row.municipality ?? "",
  biStatus: row.bi_status ?? "pendente",
});

export const Route = createFileRoute("/api/public/mototaxi-passenger")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getPassengerProfile",
        summary: "The signed-in user's passenger registration, or null before they register.",
        output: z.object({ passenger: Passenger.nullable() }),
        handler: async () => {
          const row = (await fromSite(() => getMyPassengerProfile())) as Row | null;
          return { passenger: row ? toPassenger(row) : null };
        },
      }),
      apiPut({
        name: "savePassengerProfile",
        summary: "Create or update the passenger registration; the administration verifies the ID before rides.",
        input: z.object({
          province: z.string().trim().min(2).max(80),
          municipality: z.string().trim().min(2).max(80),
          fullName: z.string().trim().min(3).max(120),
          phone: z.string().trim().min(6).max(40),
          biNumber: z.string().trim().min(14).max(30),
          termsAccepted: z.boolean(),
        }),
        output: z.object({ passenger: Passenger }),
        handler: async ({ input }) => {
          const row = (await fromSite(() => saveMyPassengerProfile({ data: input }))) as Row;
          return { passenger: toPassenger(row) };
        },
      }),
    ),
  },
});
