import { createFileRoute } from "@tanstack/react-router";
import { seoHead, SITE_URL, SITE_NAME, NOINDEX, getProductSeo, getSellerSeo } from "@/lib/seo";
import { useQuery } from "@tanstack/react-query";
import { MapPin, Store } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { EmptyState, ProductGrid, Section } from "@/components/product-grid";
import { PRODUCT_SELECT, sellerName, type ProductListItem } from "@/lib/queries";

export const Route = createFileRoute("/vendedor/$id")({
  loader: ({ params }) => getSellerSeo({ data: { id: params.id } }).catch(() => null),
  head: ({ params, loaderData }) => {
    const s = loaderData;
    if (!s) return { meta: [{ title: "Vendedor — Bazar do Bié" }, NOINDEX] };
    return seoHead({ path: `/vendedor/${params.id}`, title: `${s.name} — Vendedor no Bazar do Bié`, description: `Produtos à venda por ${s.name}${s.municipality ? " em " + s.municipality : ""}, Província do Bié, no Bazar do Bié.`, type: "profile" });
  },

  component: SellerPage,
});

function SellerPage() {
  const { id } = Route.useParams();
  const { data: seller } = useQuery({
    queryKey: ["public-seller", id],
    queryFn: async () => {
      const { data } = await supabase.from("sellers").select("id, full_name, store_name, municipality").eq("id", id).maybeSingle();
      return data;
    },
  });
  const { data: products, isLoading } = useQuery({
    queryKey: ["seller-products-public", id],
    queryFn: async () => {
      const { data } = await supabase
        .from("products")
        .select(PRODUCT_SELECT)
        .eq("seller_id", id)
        .eq("status", "aprovado")
        .order("created_at", { ascending: false });
      return (data ?? []) as unknown as ProductListItem[];
    },
  });
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-5">
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4">
          <span className="grid h-12 w-12 place-items-center rounded-xl bg-primary/15 text-primary">
            <Store className="h-6 w-6" />
          </span>
          <div>
            <h1 className="font-display text-xl font-black">{sellerName(seller)}</h1>
            <p className="flex items-center gap-1 text-sm text-muted-foreground">
              <MapPin className="h-3 w-3" /> {seller?.municipality || "Bié"}
            </p>
          </div>
        </div>
        <Section title="Produtos">
          {isLoading ? (
            <EmptyState>A carregar…</EmptyState>
          ) : products && products.length > 0 ? (
            <ProductGrid products={products} />
          ) : (
            <EmptyState>Este vendedor ainda não tem produtos aprovados.</EmptyState>
          )}
        </Section>
      </main>
      <SiteFooter />
    </div>
  );
}
