import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiDelete, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { cancelRideRequest, createRideRequest, getRideStatus } from "@/lib/mototaxi.functions";

const RideRef = z.object({ requestId: z.uuid(), token: z.uuid() });

export const Route = createFileRoute("/api/public/mototaxi-rides")({
  server: {
    handlers: apiHandlers(
      apiPost({
        name: "createRide",
        summary: "Send a ride request to one driver, with the website's passenger verification and fare rules.",
        input: z.object({
          driverId: z.uuid(),
          pickupLat: z.number().min(-90).max(90),
          pickupLng: z.number().min(-180).max(180),
          pickupDescription: z.string().trim().max(240).default(""),
          destinationDescription: z.string().trim().min(2).max(240),
          destinationLat: z.number().min(-90).max(90).optional(),
          destinationLng: z.number().min(-180).max(180).optional(),
          paymentMethod: z.enum(["Dinheiro", "Multicaixa Express", "Transferência bancária", "TPA"]),
          priceMode: z.enum(["automatic", "driver_proposal"]),
        }),
        output: z.object({ requestId: z.uuid(), token: z.uuid(), status: z.string(), fareKz: z.number().nullable() }),
        handler: async ({ input }) => {
          const { destinationLat, destinationLng, ...rest } = input;
          const result = await fromSite(() =>
            createRideRequest({
              data: {
                ...rest,
                // The server takes name and phone from the verified passenger registration.
                passengerName: "Passageiro",
                passengerPhone: "000000",
                ...(destinationLat !== undefined && destinationLng !== undefined ? { destinationLat, destinationLng } : {}),
              },
            }),
          );
          return { requestId: result.requestId, token: result.token, status: result.status, fareKz: result.fareKz ?? null };
        },
      }),
      apiGet({
        name: "getRide",
        summary: "A ride request's state, driver and timeline, for the passenger who holds its token.",
        input: RideRef,
        output: z.object({
          status: z.string(),
          destination: z.string(),
          pickup: z.string(),
          distanceMeters: z.number().nullable(),
          fareKz: z.number().nullable(),
          proposedFareKz: z.number().nullable(),
          vehicleType: z.string(),
          reviewSubmitted: z.boolean(),
          events: z.array(z.object({ status: z.string(), at: z.string(), label: z.string() })),
          driver: z
            .object({
              fullName: z.string(),
              phone: z.string(),
              photoUrl: z.string().nullable(),
              vehicleText: z.string(),
              rating: z.number(),
              tripsCount: z.number(),
            })
            .nullable(),
        }),
        handler: async ({ input }) => {
          const ride = await fromSite(() => getRideStatus({ data: input }));
          const events = Array.isArray(ride.events) ? (ride.events as { status?: unknown; at?: unknown; label?: unknown }[]) : [];
          return {
            status: String(ride.status),
            destination: ride.destination ?? "",
            pickup: ride.pickup ?? "",
            distanceMeters: ride.distanceMeters,
            fareKz: ride.fareKz,
            proposedFareKz: ride.proposedFareKz,
            vehicleType: ride.vehicleType,
            reviewSubmitted: ride.reviewSubmitted,
            events: events.map((event) => ({ status: String(event.status ?? ""), at: String(event.at ?? ""), label: String(event.label ?? "") })),
            driver: ride.driver
              ? {
                  fullName: ride.driver.fullName,
                  phone: ride.driver.phone,
                  photoUrl: ride.driver.photoUrl,
                  vehicleText: [ride.driver.vehicle.make, ride.driver.vehicle.model, ride.driver.vehicle.color, ride.driver.vehicle.plate].filter(Boolean).join(" · "),
                  rating: ride.driver.rating,
                  tripsCount: ride.driver.tripsCount,
                }
              : null,
          };
        },
      }),
      apiDelete({
        name: "cancelRide",
        summary: "Cancel a ride request that is still waiting for the driver.",
        input: RideRef,
        output: z.object({ ok: z.boolean() }),
        handler: async ({ input }) => {
          await fromSite(() => cancelRideRequest({ data: input }));
          return { ok: true };
        },
      }),
    ),
  },
});
