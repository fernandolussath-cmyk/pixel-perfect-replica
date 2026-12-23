import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { resolveServiceImage, serviceStartingPrice } from "@/lib/company-service-display";
import { signApprovedProductImages } from "@/lib/product-api.server";

const PricingOption = z.object({
  label: z.string(),
  billing_unit: z.string(),
  amount: z.number().nullable(),
  vehicle_type: z.string().nullable().optional(),
  wash_type: z.string().nullable().optional(),
});

export const Route = createFileRoute("/api/public/company-services")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listCompanyServices",
        summary: "Browse active Bazar do Bié service categories and offers.",
        public: true,
        output: z.object({
          categories: z.array(
            z.object({
              id: z.uuid(),
              name: z.string(),
              slug: z.string(),
              description: z.string(),
              imageUrl: z.string().nullable(),
            }),
          ),
          services: z.array(
            z.object({
              id: z.uuid(),
              categoryId: z.uuid().nullable(),
              categoryName: z.string().nullable(),
              title: z.string(),
              description: z.string(),
              imageUrl: z.string().nullable(),
              modalities: z.array(z.string()),
              pricingOptions: z.array(PricingOption),
              priceDisplayEnabled: z.boolean(),
              customQuoteRequired: z.boolean(),
              startingPrice: z.number().nullable(),
            }),
          ),
        }),
        handler: async ({ supabase }) => {
          const [categoryResult, serviceResult] = await Promise.all([
            supabase
              .from("service_categories")
              .select("id,name,slug,description,image_url")
              .eq("active", true)
              .order("sort_order")
              .order("name"),
            supabase
              .from("company_services_catalog")
              .select(
                "id,category_id,title,description,image_url,modalities,pricing_options,price_display_enabled,custom_quote_required,category_name",
              )
              .eq("active", true)
              .order("sort_order")
              .order("title"),
          ]);
          if (categoryResult.error) throw categoryResult.error;
          if (serviceResult.error) throw serviceResult.error;

          const categories = (categoryResult.data ?? []).map((category) => ({
            id: category.id,
            name: category.name,
            slug: category.slug,
            description: category.description ?? "",
            imageUrl: category.image_url || null,
          }));
          const display = (service: { id: string | null; title: string | null; category_id: string | null; category_name: string | null; image_url: string | null }) => ({
            id: service.id ?? "",
            title: service.title ?? "",
            category_id: service.category_id,
            category_name: service.category_name,
            image_url: service.image_url,
          });
          const images = (serviceResult.data ?? []).map((service) => resolveServiceImage(display(service)));
          const signed = await signApprovedProductImages(supabase, images.filter(Boolean));
          const services = (serviceResult.data ?? []).flatMap((service, index) => {
            const id = service.id;
            const title = service.title;
            if (!id || !title) return [];
            const rawOptions = Array.isArray(service.pricing_options) ? service.pricing_options : [];
            const pricingOptions = rawOptions.map((option) => {
              const record = option && typeof option === "object" ? (option as Record<string, unknown>) : {};
              const amount = record["amount"];
              return {
                label: String(record["label"] ?? ""),
                billing_unit: String(record["billing_unit"] ?? "a_partir"),
                amount: amount === null || amount === undefined ? null : Number(amount),
                vehicle_type: typeof record["vehicle_type"] === "string" ? record["vehicle_type"] : null,
                wash_type: typeof record["wash_type"] === "string" ? record["wash_type"] : null,
              };
            });
            return [
              {
                id,
                categoryId: service.category_id,
                categoryName: service.category_name,
                title,
                description: service.description ?? "",
                imageUrl: signed.get(images[index] ?? "") ?? null,
                modalities: (Array.isArray(service.modalities) ? service.modalities : []).filter(
                  (item): item is string => typeof item === "string",
                ),
                pricingOptions,
                priceDisplayEnabled: service.price_display_enabled ?? false,
                customQuoteRequired: service.custom_quote_required ?? false,
                startingPrice: serviceStartingPrice(display(service)),
              },
            ];
          });

          return { categories, services };
        },
      }),
    ),
  },
});