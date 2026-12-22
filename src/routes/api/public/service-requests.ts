import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";

const ServiceRequest = z.object({
  id: z.uuid(),
  requestCode: z.string(),
  serviceTitle: z.string(),
  status: z.string(),
  quote: z.number().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});

type RequestRow = {
  id: string;
  request_code: string;
  service_title_snapshot: string;
  status: string;
  admin_quote: number | string | null;
  created_at: string;
};

const toRequest = (row: RequestRow) => ({
  id: row.id,
  requestCode: row.request_code,
  serviceTitle: row.service_title_snapshot,
  status: row.status,
  quote: row.admin_quote === null ? null : Number(row.admin_quote),
  createdAt: new Date(row.created_at).toISOString(),
});

const COLUMNS = "id,request_code,service_title_snapshot,status,admin_quote,created_at";

export const Route = createFileRoute("/api/public/service-requests")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMyServiceRequests",
        summary: "List the Bazar do Bié service requests the signed-in customer sent.",
        output: z.object({ requests: z.array(ServiceRequest) }),
        handler: async ({ supabase, userId }) => {
          const { data, error } = await supabase
            .from("company_service_requests")
            .select(COLUMNS)
            .eq("customer_user_id", userId)
            .order("created_at", { ascending: false })
            .limit(100);
          if (error) throw error;
          return { requests: ((data ?? []) as unknown as RequestRow[]).map(toRequest) };
        },
      }),
      apiPost({
        name: "createServiceRequest",
        summary: "Send a request for a Bazar do Bié service from the signed-in customer's account.",
        input: z.object({
          serviceId: z.uuid(),
          customerName: z.string().trim().min(2).max(120),
          customerPhone: z.string().trim().regex(/^[+0-9() .-]{6,40}$/),
          location: z.string().trim().min(4).max(300),
          modality: z.string().trim().max(120).optional(),
          pricingOption: z
            .object({
              label: z.string(),
              billingUnit: z.string(),
              vehicleType: z.string().nullable().optional(),
              washType: z.string().nullable().optional(),
            })
            .optional(),
          notes: z.string().trim().max(1500).optional(),
        }),
        output: ServiceRequest,
        handler: async ({ input, supabase, userId }) => {
          const option = input.pricingOption;
          const code = `BS-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
          const { data, error } = await supabase
            .from("company_service_requests")
            .insert({
              request_code: code,
              customer_user_id: userId,
              customer_name: input.customerName,
              customer_phone: input.customerPhone,
              service_id: input.serviceId,
              service_title_snapshot: "",
              category_name_snapshot: "",
              modality_snapshot: input.modality ?? "",
              pricing_snapshot: option
                ? {
                    label: option.label,
                    billing_unit: option.billingUnit,
                    ...(option.vehicleType ? { vehicle_type: option.vehicleType } : {}),
                    ...(option.washType ? { wash_type: option.washType } : {}),
                  }
                : {},
              vehicle_type: option?.vehicleType && option.vehicleType !== "qualquer" ? option.vehicleType : null,
              wash_type: option?.washType ?? null,
              location: input.location,
              notes: input.notes ?? "",
            })
            .select(COLUMNS)
            .single();
          if (error) {
            // The database rule explains a refused request in the customer's words.
            if (error.code === "P0001") throw apiError(400, error.message);
            throw error;
          }
          return toRequest(data as unknown as RequestRow);
        },
      }),
    ),
  },
});
