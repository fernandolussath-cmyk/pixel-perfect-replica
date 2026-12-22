import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { publicStorageUrl } from "@/lib/api-bridge.server";
import { apiGet, apiHandlers } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/food")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listFood",
        summary: "Approved restaurants and the dishes and drinks they have available.",
        public: true,
        output: z.object({
          restaurants: z.array(
            z.object({
              id: z.uuid(),
              name: z.string(),
              description: z.string(),
              phone: z.string(),
              address: z.string(),
              province: z.string(),
              municipality: z.string(),
              logoUrl: z.string().nullable(),
              isOpen: z.boolean(),
              paymentMethods: z.array(z.string()),
              paymentInstructions: z.string(),
            }),
          ),
          items: z.array(
            z.object({
              id: z.uuid(),
              restaurantId: z.uuid(),
              title: z.string(),
              description: z.string(),
              category: z.string(),
              priceKz: z.number(),
              imageUrl: z.string().nullable(),
            }),
          ),
        }),
        handler: async ({ supabase }) => {
          const db = supabase as any;
          const [restaurants, items] = await Promise.all([
            db
              .from("food_restaurants")
              .select("id,name,description,phone,address,province,municipality,logo_path,is_open,payment_methods,payment_instructions")
              .eq("status", "aprovado")
              .order("created_at", { ascending: false })
              .limit(100),
            db
              .from("food_menu_items")
              .select("id,restaurant_id,title,description,category,price_kz,image_path")
              .eq("available", true)
              .order("created_at", { ascending: false })
              .limit(240),
          ]);
          if (restaurants.error) throw restaurants.error;
          if (items.error) throw items.error;
          const known = new Set((restaurants.data ?? []).map((row: any) => row.id));
          return {
            restaurants: (restaurants.data ?? []).map((row: any) => ({
              id: row.id,
              name: row.name ?? "",
              description: row.description ?? "",
              phone: row.phone ?? "",
              address: row.address ?? "",
              province: row.province ?? "",
              municipality: row.municipality ?? "",
              logoUrl: publicStorageUrl("food-media", row.logo_path),
              isOpen: Boolean(row.is_open),
              paymentMethods: Array.isArray(row.payment_methods) && row.payment_methods.length ? row.payment_methods : ["Dinheiro"],
              paymentInstructions: row.payment_instructions ?? "",
            })),
            items: (items.data ?? [])
              .filter((row: any) => known.has(row.restaurant_id))
              .map((row: any) => ({
                id: row.id,
                restaurantId: row.restaurant_id,
                title: row.title ?? "",
                description: row.description ?? "",
                category: row.category ?? "Outros",
                priceKz: Number(row.price_kz ?? 0),
                imageUrl: publicStorageUrl("food-media", row.image_path),
              })),
          };
        },
      }),
    ),
  },
});
