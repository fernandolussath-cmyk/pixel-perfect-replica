import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";

export const Route = createFileRoute("/api/public/food-orders")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMyFoodOrders",
        summary: "The signed-in customer's food orders with their items and progress.",
        output: z.object({
          orders: z.array(
            z.object({
              id: z.uuid(),
              restaurantId: z.uuid(),
              status: z.string(),
              totalKz: z.number(),
              createdAt: z.string(),
              fulfillment: z.string(),
              paymentMethod: z.string(),
              items: z.array(z.object({ title: z.string(), quantity: z.number(), unitPriceKz: z.number() })),
            }),
          ),
        }),
        handler: async ({ supabase, userId }) => {
          const { data, error } = await (supabase as any)
            .from("food_orders")
            .select("id,restaurant_id,status,total_kz,created_at,fulfillment,payment_method,food_order_items(title,quantity,unit_price_kz)")
            .eq("customer_id", userId)
            .order("created_at", { ascending: false })
            .limit(40);
          if (error) throw error;
          return {
            orders: (data ?? []).map((row: any) => ({
              id: row.id,
              restaurantId: row.restaurant_id,
              status: row.status ?? "",
              totalKz: Number(row.total_kz ?? 0),
              createdAt: String(row.created_at),
              fulfillment: row.fulfillment ?? "",
              paymentMethod: row.payment_method ?? "",
              items: (row.food_order_items ?? []).map((item: any) => ({
                title: item.title ?? "",
                quantity: Number(item.quantity ?? 0),
                unitPriceKz: Number(item.unit_price_kz ?? 0),
              })),
            })),
          };
        },
      }),
      apiPost({
        name: "createFoodOrder",
        summary: "Send a food order to one restaurant, with the website's ordering rules.",
        input: z.object({
          restaurantId: z.uuid(),
          name: z.string().trim().min(2).max(120),
          phone: z.string().trim().min(6).max(40),
          fulfillment: z.enum(["levantamento", "entrega_restaurante", "expresso"]),
          address: z.string().trim().max(300).default(""),
          notes: z.string().trim().max(500).default(""),
          paymentMethod: z.string().trim().min(2).max(80),
          items: z.array(z.object({ id: z.uuid(), quantity: z.number().int().min(1).max(99) })).min(1).max(40),
        }),
        output: z.object({ ok: z.boolean() }),
        handler: async ({ input, supabase }) => {
          const { error } = await (supabase as any).rpc("place_food_order", {
            _restaurant_id: input.restaurantId,
            _name: input.name,
            _phone: input.phone,
            _fulfillment: input.fulfillment,
            _address: input.address,
            _notes: input.notes,
            _items: input.items,
            _payment_method: input.paymentMethod,
          });
          // The database function explains its own refusals (closed restaurant, unavailable item).
          if (error) throw apiError(400, error.message || "Não foi possível enviar a encomenda.");
          return { ok: true };
        },
      }),
    ),
  },
});
