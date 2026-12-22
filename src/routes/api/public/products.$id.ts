import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { signApprovedProductImages } from "@/lib/product-api.server";

const ProductImage = z.object({ url: z.string(), position: z.number().int() });
const ProductVariant = z.object({
  id: z.uuid(),
  label: z.string(),
  imageUrl: z.string().nullable(),
  price: z.number(),
  position: z.number().int(),
});

type ProductDetailRow = {
  id: string;
  name: string;
  description: string;
  price: number | string;
  original_price: number | string | null;
  condition: string;
  location: string;
  delivery_fee: number | string;
  delivery_scope: string;
  delivery_location: string;
  min_order_quantity: number;
  created_at: string;
  product_images: { url: string; position: number }[] | null;
  product_variants:
    | { id: string; label: string; image_url: string; price: number | string; position: number; active: boolean }[]
    | null;
  sellers: {
    id: string;
    full_name: string;
    store_name: string | null;
    municipality: string;
    province: string | null;
  } | null;
  categories: { name: string; slug: string } | null;
};

export const Route = createFileRoute("/api/public/products/$id")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "getProduct",
        summary: "Read an approved product and its available options.",
        public: true,
        input: z.object({ id: z.uuid() }),
        output: z.object({
          product: z
            .object({
              id: z.uuid(),
              name: z.string(),
              description: z.string(),
              price: z.number(),
              originalPrice: z.number().nullable(),
              condition: z.string(),
              location: z.string(),
              deliveryFee: z.number(),
              deliveryScope: z.string(),
              deliveryLocation: z.string(),
              minimumQuantity: z.number().int(),
              createdAt: z.iso.datetime({ offset: true }),
              sellerName: z.string(),
              sellerId: z.uuid().nullable(),
              paymentMethods: z.array(z.string()),
              municipality: z.string(),
              province: z.string().nullable(),
              categoryName: z.string().nullable(),
              categorySlug: z.string().nullable(),
              images: z.array(ProductImage),
              variants: z.array(ProductVariant),
            })
            .nullable(),
        }),
        handler: async ({ input, supabase }) => {
          const { data, error } = await supabase
            .from("products")
            .select(
              "id,name,description,price,original_price,condition,location,delivery_fee,delivery_scope,delivery_location,min_order_quantity,created_at,product_images(url,position),product_variants(id,label,image_url,price,position,active),sellers(id,full_name,store_name,municipality,province),categories(name,slug)",
            )
            .eq("id", input.id)
            .eq("status", "aprovado")
            .maybeSingle();
          if (error) throw error;
          if (!data) return { product: null };

          const row = data as unknown as ProductDetailRow;
          const images = [...(row.product_images ?? [])].sort((a, b) => a.position - b.position);
          const variants = (row.product_variants ?? [])
            .filter((variant) => variant.active)
            .sort((a, b) => a.position - b.position);
          const rawImagePaths = [
            ...images.map((image) => image.url),
            ...variants.map((variant) => variant.image_url),
          ];
          const imageUrls = await signApprovedProductImages(supabase, rawImagePaths);
          // Only the accepted method names of this approved listing's seller, as the website product page shows them.
          let paymentMethods: string[] = [];
          if (row.sellers?.id) {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            const { data: methods } = await supabaseAdmin
              .from("seller_payment_methods")
              .select("method")
              .eq("seller_id", row.sellers.id)
              .order("method");
            paymentMethods = (methods ?? []).map((entry) => String(entry.method));
          }
          const product = {
            id: row.id,
            name: row.name,
            description: row.description,
            price: Number(row.price),
            originalPrice: row.original_price === null ? null : Number(row.original_price),
            condition: row.condition,
            location: row.location,
            deliveryFee: Number(row.delivery_fee),
            deliveryScope: row.delivery_scope,
            deliveryLocation: row.delivery_location,
            minimumQuantity: Math.max(1, Number(row.min_order_quantity)),
            createdAt: row.created_at,
            sellerName: row.sellers?.store_name || row.sellers?.full_name || "Vendedor",
            sellerId: row.sellers?.id ?? null,
            paymentMethods,
            municipality: row.sellers?.municipality || row.location,
            province: row.sellers?.province ?? null,
            categoryName: row.categories?.name ?? null,
            categorySlug: row.categories?.slug ?? null,
            images: images.map((image) => ({
              url: imageUrls.get(image.url) ?? "",
              position: image.position,
            })),
            variants: variants.map((variant) => ({
              id: variant.id,
              label: variant.label,
              imageUrl: imageUrls.get(variant.image_url) ?? null,
              price: Number(variant.price),
              position: variant.position,
            })),
          };

          return { product };
        },
      }),
    ),
  },
});