import { createFileRoute } from "@tanstack/react-router";
import { seoHead, SITE_URL, SITE_NAME } from "@/lib/seo";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { EmptyState, ProductGrid } from "@/components/product-grid";
import { PRODUCT_SELECT, useCategories, useMunicipalities, type ProductListItem } from "@/lib/queries";
import { ProvinceMunicipalitySelect } from "@/components/ProvinceMunicipalitySelect";

export const Route = createFileRoute("/")({
  head: () => ({
    ...seoHead({
      path: "/",
      title: "Bazar do Bié — Comércio e serviços digitais em Angola",
      description: "Produtos, serviços e restaurantes em Angola. Bazar do Bié: base no Bié, expansão gradual com Huambo como primeiro mercado. Disponibilidade por localidade.",
    }),
    scripts: [{ type: "application/ld+json", children: JSON.stringify({ "@context": "https://schema.org", "@graph": [
      { "@type": "Organization", "@id": SITE_URL + "/#org", name: SITE_NAME, url: SITE_URL, logo: SITE_URL + "/bazar-do-bie-logo.svg", description: "Plataforma de comércio e serviços digitais em Angola, com base no Bié e expansão operacional gradual. Huambo é o primeiro mercado de expansão; a disponibilidade depende da localidade." },
      { "@type": "WebSite", "@id": SITE_URL + "/#website", name: SITE_NAME, url: SITE_URL, inLanguage: "pt-AO", publisher: { "@id": SITE_URL + "/#org" },
        potentialAction: { "@type": "SearchAction", target: SITE_URL + "/pesquisa?q={search_term_string}", "query-input": "required name=search_term_string" } },
    ] }) }],
  }),
  component: Index,
});

function ProductSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
      {Array.from({ length: 8 }).map((_, index) => (
        <div key={index} className="overflow-hidden rounded-[1.35rem] border border-border bg-card">
          <div className="aspect-square animate-pulse bg-secondary" />
          <div className="space-y-3 p-3 sm:p-4">
            <div className="h-4 w-4/5 animate-pulse rounded bg-secondary" />
            <div className="h-5 w-2/5 animate-pulse rounded bg-secondary" />
            <div className="h-3 w-1/3 animate-pulse rounded bg-secondary" />
          </div>
        </div>
      ))}
    </div>
  );
}

function Index() {
  const { data: categories } = useCategories();
  const { data: municipalities } = useMunicipalities();
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedProvince, setSelectedProvince] = useState("");
  const [selectedMunicipality, setSelectedMunicipality] = useState("");
  const [condition, setCondition] = useState("");

  const products = useQuery({
    queryKey: ["home-marketplace-products"],
    staleTime: 60_000,
    queryFn: async () => {
      const richQuery = await supabase
        .from("products")
        .select(PRODUCT_SELECT)
        .eq("status", "aprovado")
        .order("created_at", { ascending: false })
        .limit(200);

      if (!richQuery.error) return richQuery.data as unknown as ProductListItem[];

      // Older production databases may not yet have the additive product/seller
      // columns introduced by later migrations (for example sellers.province).
      // Fall back to the original baseline schema so approved products remain
      // visible while the database migrations are brought up to date.
      const schemaMismatchCodes = new Set(["42703", "PGRST204", "PGRST200"]);
      const isSchemaMismatch =
        schemaMismatchCodes.has(richQuery.error.code ?? "") ||
        /column .* does not exist|could not find the .* column|relationship .* not found/i.test(richQuery.error.message ?? "");

      if (!isSchemaMismatch) throw richQuery.error;

      const legacyQuery = await supabase
        .from("products")
        .select("id, name, price, condition, location, status, sold_count, created_at, is_demo, product_images(url, position), sellers(id, full_name, store_name, municipality), categories(name, slug)")
        .eq("status", "aprovado")
        .order("created_at", { ascending: false })
        .limit(200);

      if (legacyQuery.error) throw legacyQuery.error;

      return (legacyQuery.data ?? []).map((product) => ({
        ...product,
        original_price: null,
        delivery_fee: 0,
        delivery_scope: "unconfigured" as const,
        min_order_quantity: 1,
        sellers: product.sellers
          ? { ...product.sellers, province: null }
          : null,
      })) as unknown as ProductListItem[];
    },
  });

  const provinceMunicipalities = (municipalities ?? [])
    .filter((item) => !selectedProvince || item.province === selectedProvince)
    .map((item) => item.name);
  const visibleProducts = (products.data ?? []).filter((product) => {
    const matchesCategory = !selectedCategory || product.categories?.slug === selectedCategory;
    const productMunicipality = product.sellers?.municipality || product.location || "";
    const matchesLocation = selectedMunicipality
      ? productMunicipality.toLocaleLowerCase("pt") === selectedMunicipality.toLocaleLowerCase("pt")
      : !selectedProvince || provinceMunicipalities.some((name) => name.toLocaleLowerCase("pt") === productMunicipality.toLocaleLowerCase("pt"));
    const matchesCondition = !condition || product.condition === condition;
    return matchesCategory && matchesLocation && matchesCondition;
  });

  return (
    <div className="min-h-screen overflow-x-hidden bg-background text-foreground">
      <SiteHeader homepageStyle />
      <main className="mx-auto max-w-7xl space-y-4 px-3 pb-28 pt-4 sm:px-5 sm:pt-5 md:pb-12">
        <section className="space-y-3 rounded-b-xl border-b border-border px-1 pb-4 pt-2">
          <div className="flex items-center justify-between gap-3">
            <h1 className="font-display text-xl font-black tracking-tight sm:text-2xl">Todos os produtos</h1>
          </div>

          <div className="grid min-w-0 grid-cols-2 items-start gap-2">
            <select value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)} className="h-10 min-w-0 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none focus:border-primary">
              <option value="">Todas as categorias</option>
              {categories?.map((category) => <option key={category.id} value={category.slug}>{category.name}</option>)}
            </select>

            <div className="min-w-0">
              <ProvinceMunicipalitySelect
                municipalities={municipalities ?? []}
                value={selectedMunicipality}
                onChange={setSelectedMunicipality}
                onProvinceChange={(province) => { setSelectedProvince(province); setSelectedMunicipality(""); }}
                required={false}
                provinceLabel="Província"
                municipalityLabel="Município"
                className="h-10 min-w-0 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none focus:border-primary"
              />
            </div>

            <select value={condition} onChange={(event) => setCondition(event.target.value)} className="h-10 min-w-0 w-full rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none focus:border-primary">
              <option value="">Novo e usado</option>
              <option value="novo">Novo</option>
              <option value="usado">Usado</option>
            </select>

            <button
              type="button"
              onClick={() => { setSelectedCategory(""); setSelectedProvince(""); setSelectedMunicipality(""); setCondition(""); }}
              className="h-10 min-w-0 w-full rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground transition hover:border-primary"
            >
              Limpar filtros
            </button>
          </div>
        </section>

        <section className="space-y-3">
          {products.isLoading ? (
            <ProductSkeleton />
          ) : products.isError ? (
            <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-center">
              <p className="text-sm font-semibold text-destructive">Não foi possível carregar os produtos.</p>
              <button onClick={() => products.refetch()} className="mt-3 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold">Tentar novamente</button>
            </div>
          ) : visibleProducts.length ? (
            <ProductGrid products={visibleProducts} />
          ) : (
            <EmptyState>Não encontrámos produtos com estes filtros.</EmptyState>
          )}
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
