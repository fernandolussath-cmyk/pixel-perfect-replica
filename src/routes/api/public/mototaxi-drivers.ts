import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiGet, apiHandlers } from "@/lib/api-route";
import { listNearbyDrivers } from "@/lib/mototaxi.functions";

const Driver = z.object({
  id: z.uuid(),
  fullName: z.string(),
  vehicleType: z.string(),
  photoUrl: z.string().nullable(),
  vehiclePhotoUrl: z.string().nullable(),
  rating: z.number(),
  tripsCount: z.number(),
  acceptedPaymentMethods: z.array(z.string()),
  vehicleText: z.string(),
  municipality: z.string(),
  distanceKm: z.number(),
});

export const Route = createFileRoute("/api/public/mototaxi-drivers")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listNearbyDrivers",
        summary: "Approved, available drivers near a pickup point, nearest first.",
        public: true,
        input: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
        output: z.object({ drivers: z.array(Driver), radiusKm: z.number() }),
        handler: async ({ input }) => {
          const result = await fromSite(() => listNearbyDrivers({ data: input }));
          return {
            radiusKm: result.serviceArea.radiusKm,
            drivers: result.drivers.map((d) => ({
              id: d.id,
              fullName: d.fullName,
              vehicleType: d.vehicleType,
              photoUrl: d.photoUrl,
              vehiclePhotoUrl: d.vehiclePhotoUrl,
              rating: d.rating,
              tripsCount: d.tripsCount,
              acceptedPaymentMethods: d.acceptedPaymentMethods as string[],
              vehicleText: [d.vehicle.make, d.vehicle.model, d.vehicle.color, d.vehicle.plate].filter(Boolean).join(" · "),
              municipality: d.municipality ?? "",
              distanceKm: d.distanceKm,
            })),
          };
        },
      }),
    ),
  },
});
