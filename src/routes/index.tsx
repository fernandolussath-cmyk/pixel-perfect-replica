import { createFileRoute } from "@tanstack/react-router";
import { seoHead, SITE_URL, SITE_NAME } from "@/lib/seo";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Search } from "lucide-react";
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
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedProvince, setSelectedProvince] = useState("");
  const [selectedMunicipality, setSelectedMunicipality] = useState("");
  const [condition, setCondition] = useState("");

  const products = useQuery({
    queryKey: ["home-marketplace-products"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select(PRODUCT_SELECT)
        .eq("status", "aprovado")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data as unknown as ProductListItem[];
    },
  });

  const provinceMunicipalities = (municipalities ?? [])
    .filter((item) => !selectedProvince || item.province === selectedProvince)
    .map((item) => item.name);
  const visibleProducts = (products.data ?? []).filter((product) => {
    const term = searchTerm.trim().toLocaleLowerCase("pt");
    const matchesTerm = !term || [
      product.name, product.categories?.name, product.location,
      product.sellers?.municipality, product.sellers?.full_name, product.sellers?.store_name,
    ].filter(Boolean).some((value) => String(value).toLocaleLowerCase("pt").includes(term));
    const matchesCategory = !selectedCategory || product.categories?.slug === selectedCategory;
    const productMunicipality = product.sellers?.municipality || product.location || "";
    const matchesLocation = selectedMunicipality
      ? productMunicipality.toLocaleLowerCase("pt") === selectedMunicipality.toLocaleLowerCase("pt")
      : !selectedProvince || provinceMunicipalities.some((name) => name.toLocaleLowerCase("pt") === productMunicipality.toLocaleLowerCase("pt"));
    const matchesCondition = !condition || product.condition === condition;
    return matchesTerm && matchesCategory && matchesLocation && matchesCondition;
  });

  return (
    <div className="min-h-screen overflow-x-hidden bg-background text-foreground">
      <SiteHeader showSearch={false} />
      <main className="mx-auto max-w-7xl space-y-5 px-3 pb-28 pt-4 sm:px-5 sm:pt-6 md:pb-12">
        <section className="space-y-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-primary sm:text-xs">Marketplace nacional</p>
            <h1 className="mt-1 font-display text-2xl font-black tracking-tight sm:text-3xl">Produtos</h1>
            <p className="mt-1 text-xs text-muted-foreground sm:text-sm">Encontra produtos por palavra-chave, categoria e localização.</p>
          </div>

          <div className="grid gap-2 rounded-2xl border border-border bg-card p-3 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
            <label className="block space-y-1 text-xs font-semibold text-muted-foreground sm:col-span-2 lg:col-span-1">
              Pesquisar
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="Nome do produto ou vendedor" className="h-11 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-sm text-foreground outline-none focus:border-primary" />
              </div>
            </label>
            <label className="block space-y-1 text-xs font-semibold text-muted-foreground">
              Categoria
              <select value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-primary">
                <option value="">Todas as categorias</option>
                {categories?.map((category) => <option key={category.id} value={category.slug}>{category.name}</option>)}
              </select>
            </label>
            <div className="sm:col-span-2 lg:col-span-1">
              <ProvinceMunicipalitySelect
                municipalities={municipalities ?? []}
                value={selectedMunicipality}
                onChange={setSelectedMunicipality}
                onProvinceChange={(province) => { setSelectedProvince(province); setSelectedMunicipality(""); }}
                required={false}
                className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-primary"
              />
            </div>
            <label className="block space-y-1 text-xs font-semibold text-muted-foreground">
              Estado
              <select value={condition} onChange={(event) => setCondition(event.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-primary">
                <option value="">Novo e usado</option>
                <option value="novo">Novo</option>
                <option value="usado">Usado</option>
              </select>
            </label>
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-lg font-extrabold tracking-tight sm:text-xl">Todos os produtos</h2>
            <span className="text-xs font-medium text-muted-foreground">{products.isLoading ? "A carregar…" : `${visibleProducts.length} anúncios`}</span>
          </div>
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
