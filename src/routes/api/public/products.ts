import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/v4";

import { apiGet, apiHandlers } from "@/lib/api-route";
import { signApprovedProductImages } from "@/lib/product-api.server";

const ProductSummary = z.object({
  id: z.uuid(),
  name: z.string(),
  price: z.number(),
  originalPrice: z.number().nullable(),
  condition: z.string(),
  location: z.string(),
  sellerName: z.string(),
  municipality: z.string(),
  categoryName: z.string().nullable(),
  categorySlug: z.string().nullable(),
  province: z.string().nullable(),
  soldCount: z.number(),
  imageUrl: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});

type ProductRow = {
  id: string;
  name: string;
  price: number | string;
  original_price: number | string | null;
  condition: string;
  location: string;
  created_at: string;
  sold_count: number | null;
  product_images: { url: string; position: number }[] | null;
  sellers: {
    full_name: string;
    store_name: string | null;
    municipality: string;
    province: string | null;
  } | null;
  categories: { name: string; slug: string } | null;
};

export const Route = createFileRoute("/api/public/products")({
  server: {
    handlers: apiHandlers(
      apiGet({
        name: "listProducts",
        summary: "Browse approved products in the Bazar do Bié catalog.",
        public: true,
        input: z.object({
          query: z.string().trim().max(80).optional(),
          categorySlug: z.string().trim().max(80).optional(),
          province: z.string().trim().max(80).optional(),
          municipality: z.string().trim().max(120).optional(),
          condition: z.enum(["novo", "usado"]).optional(),
          page: z.number().int().min(0).default(0),
          pageSize: z.number().int().min(1).max(40).default(24),
        }),
        output: z.object({
          products: z.array(ProductSummary),
          nextPage: z.number().int().nullable(),
        }),
        handler: async ({ input, supabase }) => {
          let request = supabase
            .from("products")
            .select(
              // Sellers join strictly only when the buyer filters by place, so other listings are never dropped.
              `id,name,price,original_price,condition,location,created_at,sold_count,product_images(url,position),sellers${
                input.province || input.municipality ? "!inner" : ""
              }(full_name,store_name,municipality,province),categories!inner(name,slug)` as "*",
            )
            .eq("status", "aprovado")
            .order("created_at", { ascending: false })
            .order("id", { ascending: false });

          const query = input.query?.replace(/[%,_\\]/g, "").trim();
          if (query) request = request.ilike("name", `%${query}%`);
          if (input.categorySlug) request = request.eq("categories.slug", input.categorySlug);
          if (input.province) request = request.eq("sellers.province", input.province);
          if (input.municipality) request = request.ilike("sellers.municipality", input.municipality.replace(/[%_\\\\]/g, ""));
          if (input.condition) request = request.eq("condition", input.condition);

          const start = input.page * input.pageSize;
          const { data, error } = await request.range(start, start + input.pageSize - 1);
          if (error) throw error;

          const rows = (data ?? []) as unknown as ProductRow[];
          const firstImages = rows.map((row) =>
            [...(row.product_images ?? [])].sort((a, b) => a.position - b.position)[0]?.url ?? "",
          );
          const imageUrls = await signApprovedProductImages(supabase, firstImages);
          const products = rows.map((row, index) => {
            const firstImage = firstImages[index] ?? "";
            return {
              id: row.id,
              name: row.name,
              price: Number(row.price),
              originalPrice: row.original_price === null ? null : Number(row.original_price),
              condition: row.condition,
              location: row.location,
              sellerName: row.sellers?.store_name || row.sellers?.full_name || "Vendedor",
              municipality: row.sellers?.municipality || row.location,
              categoryName: row.categories?.name ?? null,
              categorySlug: row.categories?.slug ?? null,
              province: row.sellers?.province ?? null,
              soldCount: Number(row.sold_count ?? 0),
              imageUrl: imageUrls.get(firstImage) ?? null,
              createdAt: row.created_at,
            };
          });

          return {
            products,
            nextPage: rows.length === input.pageSize ? input.page + 1 : null,
          };
        },
      }),
    ),
  },
});