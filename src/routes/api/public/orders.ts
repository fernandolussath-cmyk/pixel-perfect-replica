import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiError, apiGet, apiHandlers, apiPost } from "@/lib/api-route";
import { cartCheckoutInput, reserveCartForBuyer } from "@/lib/buyer-checkout.server";

const Order = z.object({
  id: z.uuid(),
  trackingCode: z.string(),
  productName: z.string(),
  optionLabel: z.string().nullable(),
  quantity: z.number().int(),
  unitPrice: z.number(),
  deliveryFee: z.number(),
  paymentMethod: z.string(),
  status: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
});

type OrderRow = {
  id: string;
  tracking_code: string | null;
  status: string;
  created_at: string;
  requested_quantity: number | null;
  unit_price_snapshot: number | string | null;
  delivery_fee_snapshot: number | string | null;
  payment_method: string;
  variant_label_snapshot: string | null;
  products: { name: string } | null;
};

export const Route = createFileRoute("/api/public/orders")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listMyOrders",
        summary: "List the orders the signed-in buyer placed from their account.",
        output: z.object({ orders: z.array(Order) }),
        handler: async ({ supabase, userId }) => {
          const { data, error } = await supabase
            .from("product_reservations")
            .select(
              "id,tracking_code,status,created_at,requested_quantity,unit_price_snapshot,delivery_fee_snapshot,payment_method,variant_label_snapshot,products(name)",
            )
            .eq("buyer_user_id", userId)
            .order("created_at", { ascending: false })
            .order("id", { ascending: false })
            .limit(100);
          if (error) throw error;
          const rows = (data ?? []) as unknown as OrderRow[];
          return {
            orders: rows.map((row) => ({
              id: row.id,
              trackingCode: row.tracking_code ?? "",
              productName: row.products?.name ?? "Produto",
              optionLabel: row.variant_label_snapshot,
              quantity: Number(row.requested_quantity ?? 1),
              unitPrice: Number(row.unit_price_snapshot ?? 0),
              deliveryFee: Number(row.delivery_fee_snapshot ?? 0),
              paymentMethod: row.payment_method,
              status: row.status,
              createdAt: new Date(row.created_at).toISOString(),
            })),
          };
        },
      }),
      apiPost({
        name: "createOrder",
        summary: "Register the signed-in buyer's cart as purchase requests, with the same rules as the website checkout.",
        input: z.object({
          items: z
            .array(
              z.object({
                productId: z.uuid(),
                variantId: z.uuid().nullable().optional(),
                quantity: z.number().int().min(1).max(100000),
                paymentMethod: z.enum(["keche", "iban", "express"]),
              }),
            )
            .min(1)
            .max(30),
          buyerName: z.string().trim().min(2).max(120),
          buyerPhone: z.string().trim().min(6).max(40),
          buyerAlternatePhone: z.string().trim().max(40).nullable().optional(),
          buyerAddress: z.string().trim().min(3).max(240),
          buyerMunicipality: z.string().trim().min(2).max(120),
          buyerProvince: z.string().trim().min(2).max(80),
          publicLandmarks: z.string().trim().min(3).max(240),
          whatsAppConsent: z.boolean().default(false),
        }),
        output: z.object({
          orders: z.array(
            z.object({
              id: z.uuid(),
              trackingCode: z.string(),
              productName: z.string(),
              quantity: z.number().int(),
              unitPrice: z.number(),
              deliveryFee: z.number(),
            }),
          ),
        }),
        handler: async ({ input, userId }) => {
          // The website schema normalises Angolan phone numbers; reuse it so both checkouts accept the same contacts.
          const parsed = cartCheckoutInput.safeParse({
            items: input.items,
            buyerName: input.buyerName,
            buyerPhone: input.buyerPhone,
            buyerAlternatePhone: input.buyerAlternatePhone || null,
            buyerAddress: input.buyerAddress,
            buyerMunicipality: input.buyerMunicipality,
            buyerProvince: input.buyerProvince,
            publicLandmarks: input.publicLandmarks,
            buyerWhatsAppConsent: input.whatsAppConsent,
          });
          if (!parsed.success) {
            throw apiError(400, parsed.error.issues[0]?.message ?? "Dados da encomenda inválidos.");
          }
          let result: Awaited<ReturnType<typeof reserveCartForBuyer>>;
          try {
            result = await reserveCartForBuyer(parsed.data, { buyerUserId: userId });
          } catch (error) {
            // Reservation rules answer in the buyer's words (stock, minimum quantity, delivery area).
            throw apiError(400, error instanceof Error ? error.message : "Não foi possível registar a encomenda.");
          }
          return {
            orders: result.reservations.map((row) => ({
              id: row.id,
              trackingCode: row.trackingCode,
              productName: row.productName,
              quantity: row.quantity,
              unitPrice: row.unitPrice,
              deliveryFee: row.deliveryFee,
            })),
          };
        },
      }),
    ),
  },
});
