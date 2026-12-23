import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { fromSite } from "@/lib/api-bridge.server";
import { apiGet, apiHandlers, apiPut } from "@/lib/api-route";
import { getMyDriverProfile, saveMyDriverProfile } from "@/lib/mototaxi.functions";

const Driver = z.object({
  fullName: z.string(),
  phone: z.string(),
  province: z.string(),
  municipality: z.string(),
  vehicleType: z.string(),
  vehicleMake: z.string(),
  vehicleModel: z.string(),
  vehicleColor: z.string(),
  vehiclePlate: z.string(),
  biNumber: z.string(),
  acceptedPaymentMethods: z.array(z.string()),
  approvalStatus: z.string(),
  isAvailable: z.boolean(),
  rating: z.number(),
  tripsCount: z.number(),
  hasPhoto: z.boolean(),
  hasVehiclePhoto: z.boolean(),
  hasDocuments: z.boolean(),
});

type Row = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value : "");

const PaymentMethod = z.enum(["Dinheiro", "Multicaixa Express", "Transferência bancária", "TPA"]);
const photoPath = z.string().trim().max(500).nullable().optional();

export const Route = createFileRoute("/api/public/driver-profile")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getDriverProfile",
        summary: "The signed-in user's driver registration and approval state, or null before they register.",
        output: z.object({ driver: Driver.nullable() }),
        handler: async () => {
          const row = (await fromSite(() => getMyDriverProfile())) as Row | null;
          if (!row) return { driver: null };
          return {
            driver: {
              fullName: text(row["full_name"]),
              phone: text(row["phone"]),
              province: text(row["province"]),
              municipality: text(row["municipality"]),
              vehicleType: text(row["vehicle_type"]) || "moto",
              vehicleMake: text(row["vehicle_make"]),
              vehicleModel: text(row["vehicle_model"]),
              vehicleColor: text(row["vehicle_color"]),
              vehiclePlate: text(row["vehicle_plate"]),
              biNumber: text(row["bi_number"]),
              acceptedPaymentMethods: Array.isArray(row["accepted_payment_methods"]) ? (row["accepted_payment_methods"] as unknown[]).map(String) : [],
              approvalStatus: text(row["approval_status"]) || "pendente",
              isAvailable: row["is_available"] === true,
              rating: Number(row["rating"] ?? 0),
              tripsCount: Number(row["trips_count"] ?? 0),
              hasPhoto: Boolean(row["photo_path"]),
              hasVehiclePhoto: Boolean(row["vehicle_photo_path"]),
              hasDocuments: Boolean(row["license_photo_path"] && row["bi_front_photo_path"] && row["bi_back_photo_path"]),
            },
          };
        },
      }),
      apiPut({
        name: "saveDriverProfile",
        summary: "Create or update the driver registration; the administration approves it before rides. Photo paths come from uploadDriverPhoto.",
        input: z.object({
          fullName: z.string().trim().min(2).max(120),
          phone: z.string().trim().min(6).max(40),
          province: z.string().trim().min(2).max(80),
          municipality: z.string().trim().min(2).max(80),
          vehicleType: z.enum(["moto", "carro"]),
          vehicleMake: z.string().trim().max(60),
          vehicleModel: z.string().trim().max(60),
          vehicleColor: z.string().trim().max(60),
          vehiclePlate: z.string().trim().max(20),
          biNumber: z.string().trim().min(14).max(30),
          acceptedPaymentMethods: z.array(PaymentMethod).min(1).max(4),
          photoPath,
          vehiclePhotoPath: photoPath,
          licensePhotoPath: photoPath,
          biFrontPhotoPath: photoPath,
          biBackPhotoPath: photoPath,
        }),
        output: z.object({ approvalStatus: z.string() }),
        handler: async ({ input }) => {
          const result = await fromSite(() => saveMyDriverProfile({ data: input }));
          return { approvalStatus: result.approvalStatus };
        },
      }),
    ),
  },
});
