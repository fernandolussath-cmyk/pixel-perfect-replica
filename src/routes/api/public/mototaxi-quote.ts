import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiHandlers, apiPost } from "@/lib/api-route";
import { quoteMototaxiRide } from "@/lib/mototaxi.functions";

export const Route = createFileRoute("/api/public/mototaxi-quote")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "quoteRide",
        summary: "Distance and fare for a ride, or a note that the driver proposes the price when the destination is not on the map.",
        input: z.object({
          pickupLat: z.number().min(-90).max(90),
          pickupLng: z.number().min(-180).max(180),
          destinationDescription: z.string().trim().min(2).max(240),
          vehicleType: z.enum(["moto", "carro"]),
          destinationLat: z.number().min(-90).max(90).optional(),
          destinationLng: z.number().min(-180).max(180).optional(),
          resolvedDestination: z.string().trim().max(240).optional(),
        }),
        output: z.object({
          foundOnMap: z.boolean(),
          priceMode: z.string(),
          destinationLat: z.number().nullable(),
          destinationLng: z.number().nullable(),
          resolvedDestination: z.string(),
          distanceKm: z.number().nullable(),
          fareKz: z.number().nullable(),
          distanceSource: z.string(),
          rateText: z.string(),
        }),
        handler: async ({ input }) => {
          const { destinationLat, destinationLng, resolvedDestination, ...rest } = input;
          const result = await fromSite(() =>
            quoteMototaxiRide({
              data: {
                ...rest,
                municipality: "Angola",
                ...(destinationLat !== undefined && destinationLng !== undefined ? { destinationLat, destinationLng } : {}),
                ...(resolvedDestination ? { resolvedDestination } : {}),
              },
            }),
          );
          return {
            foundOnMap: result.foundOnMap,
            priceMode: result.priceMode,
            destinationLat: result.destinationLat,
            destinationLng: result.destinationLng,
            resolvedDestination: result.resolvedDestination,
            distanceKm: result.distanceKm,
            fareKz: result.fareKz,
            distanceSource: result.distanceSource,
            rateText: result.rateText,
          };
        },
      }),
    ),
  },
});
