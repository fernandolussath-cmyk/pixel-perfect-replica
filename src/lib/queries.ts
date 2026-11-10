import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const PRODUCT_SELECT =
  "id, name, price, condition, location, status, sold_count, created_at, is_demo, product_images(url, position), sellers(id, full_name, store_name, municipality), categories(name, slug)";

export type ProductListItem = {
  id: string;
  name: string;
  price: number;
  condition: string;
  location: string;
  status: string;
  sold_count: number;
  created_at: string;
  is_demo: boolean;
  product_images: { url: string; position: number }[];
  sellers: { id: string; full_name: string; store_name: string | null; municipality: string } | null;
  categories: { name: string; slug: string } | null;
};

export function firstImage(p: { product_images?: { url: string; position: number }[] | null }) {
  const imgs = [...(p.product_images ?? [])].sort((a, b) => a.position - b.position);
  return imgs[0]?.url ?? null;
}

export function sellerName(s: { full_name: string; store_name: string | null } | null | undefined) {
  if (!s) return "Vendedor";
  return s.store_name || s.full_name || "Vendedor";
}

export function useCategories(all = false) {
  return useQuery({
    queryKey: ["categories", all],
    queryFn: async () => {
      let q = supabase.from("categories").select("*").order("position").order("name");
      if (!all) q = q.eq("active", true);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
}

export function useMunicipalities() {
  return useQuery({
    queryKey: ["municipalities"],
    queryFn: async () => {
      const { data, error } = await supabase.from("municipalities").select("id, name, province, country").eq("active", true).eq("country", "Angola").order("province").order("name");
      if (error) throw error;
      return data;
    },
  });
}

export function useSiteSettings() {
  return useQuery({
    queryKey: ["site-settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("site_settings").select("*").maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}
