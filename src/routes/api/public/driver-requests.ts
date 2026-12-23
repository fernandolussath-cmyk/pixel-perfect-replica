import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { listDriverRequests, respondToRideRequest } from "@/lib/mototaxi.functions";

const Request = z.object({
  id: z.string(),
  passengerName: z.string(),
  passengerPhone: z.string(),
  pickupDescription: z.string(),
  pickupLat: z.number().nullable(),
  pickupLng: z.number().nullable(),
  destinationDescription: z.string(),
  distanceM: z.number().nullable(),
  fareKz: z.number().nullable(),
  proposedFareKz: z.number().nullable(),
  vehicleType: z.string(),
  priceMode: z.string(),
  paymentMethod: z.string(),
  status: z.string(),
  createdAt: z.string(),
  expiresAt: z.string(),
});

type Row = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : "");
const numberOrNull = (value: unknown) => (value === null || value === undefined || Number.isNaN(Number(value)) ? null : Number(value));

export const Route = createFileRoute("/api/public/driver-requests")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listDriverRequests",
        summary: "The ride requests waiting for this driver's answer and the ride in progress, oldest first.",
        output: z.object({ requests: z.array(Request) }),
        handler: async () => {
          const result = await fromSite(() => listDriverRequests());
          return {
            requests: (result.requests as Row[]).map((row) => ({
              id: text(row["id"]),
              passengerName: text(row["passenger_name"]),
              passengerPhone: text(row["passenger_phone"]),
              pickupDescription: text(row["pickup_description"]),
              pickupLat: numberOrNull(row["pickup_lat"]),
              pickupLng: numberOrNull(row["pickup_lng"]),
              destinationDescription: text(row["destination_description"]),
              distanceM: numberOrNull(row["estimated_distance_m"]),
              fareKz: numberOrNull(row["fare_estimate_kz"]),
              proposedFareKz: numberOrNull(row["driver_proposed_fare_kz"]),
              vehicleType: text(row["vehicle_type"]) || "moto",
              priceMode: text(row["price_mode"]),
              paymentMethod: text(row["payment_method"]),
              status: text(row["status"]),
              createdAt: text(row["created_at"]),
              expiresAt: text(row["expires_at"]),
            })),
          };
        },
      }),
      apiPost({
        name: "respondDriverRequest",
        summary: "Accept or refuse a ride request addressed to this driver.",
        input: z.object({ requestId: z.uuid(), accept: z.boolean() }),
        output: z.object({ accepted: z.boolean() }),
        handler: async ({ input }) => {
          await fromSite(() => respondToRideRequest({ data: input }));
          return { accepted: input.accept };
        },
      }),
    ),
  },
});
