import { createFileRoute } from "@tanstack/react-router";
import { seoHead, SITE_URL, SITE_NAME } from "@/lib/seo";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { EmptyState, ProductGrid } from "@/components/product-grid";
import { PRODUCT_SELECT, useCategories, useMunicipalities, type ProductListItem } from "@/lib/queries";
import { ProvinceMunicipalitySelect } from "@/components/ProvinceMunicipalitySelect";
import officialLogo from "@/assets/bazar-do-bie-logo-oficial.png.asset.json";
import { getLocalAnonymousEvents, getServerAnonymousEvents, rankProductsForVisitor, recordAnonymousEvent, type AnonymousEvent } from "@/lib/anonymous-recommendations";

export const Route = createFileRoute("/")({
  head: () => {
    const head = seoHead({
      path: "/",
      title: "Bazar do Bié — Comércio e serviços digitais em Angola",
      description: "Produtos, serviços e restaurantes em Angola. Bazar do Bié: base no Bié, expansão gradual com Huambo como primeiro mercado. Disponibilidade por localidade.",
    });
    return {
    ...head,
    meta: [
      ...head.meta,
      { property: "og:image", content: SITE_URL + officialLogo.url },
      { name: "twitter:image", content: SITE_URL + officialLogo.url },
    ],
    scripts: [{ type: "application/ld+json", children: JSON.stringify({ "@context": "https://schema.org", "@graph": [
      { "@type": "Organization", "@id": SITE_URL + "/#org", name: SITE_NAME, url: SITE_URL, logo: SITE_URL + "/bazar-do-bie-logo.svg", description: "Plataforma de comércio e serviços digitais em Angola, com base no Bié e expansão operacional gradual. Huambo é o primeiro mercado de expansão; a disponibilidade depende da localidade." },
      { "@type": "WebSite", "@id": SITE_URL + "/#website", name: SITE_NAME, url: SITE_URL, inLanguage: "pt-AO", publisher: { "@id": SITE_URL + "/#org" },
        potentialAction: { "@type": "SearchAction", target: SITE_URL + "/pesquisa?q={search_term_string}", "query-input": "required name=search_term_string" } },
    ] }) }],
    };
  },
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
  const [visitorEvents, setVisitorEvents] = useState<AnonymousEvent[]>([]);

  useEffect(() => {
    setVisitorEvents(getLocalAnonymousEvents());
    let active = true;
    void getServerAnonymousEvents().then((events) => {
      if (!active || !events.length) return;
      const merged = [...getLocalAnonymousEvents(), ...events];
      const unique = new Map(merged.map((event) => [
        [event.event_type, event.product_id ?? "", event.category_slug ?? "", event.created_at].join("|"),
        event,
      ]));
      setVisitorEvents([...unique.values()].slice(-200));
    });
    return () => { active = false; };
  }, []);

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
    const matchesCategory = !selectedCategory || product.categories?.slug === selectedCategory;
    const productMunicipality = product.sellers?.municipality || product.location || "";
    const matchesLocation = selectedMunicipality
      ? productMunicipality.toLocaleLowerCase("pt") === selectedMunicipality.toLocaleLowerCase("pt")
      : !selectedProvince || provinceMunicipalities.some((name) => name.toLocaleLowerCase("pt") === productMunicipality.toLocaleLowerCase("pt"));
    const matchesCondition = !condition || product.condition === condition;
    return matchesCategory && matchesLocation && matchesCondition;
  });

  const recommendedProducts = visitorEvents.length > 0
    ? rankProductsForVisitor(visibleProducts, visitorEvents).slice(0, 8)
    : [];

  return (
    <div className="min-h-screen overflow-x-hidden bg-background text-foreground">
      <SiteHeader homepageStyle />
      <main className="mx-auto max-w-7xl space-y-4 px-3 pb-28 pt-4 sm:px-5 sm:pt-5 md:pb-12">
        <section className="space-y-3 rounded-b-xl border-b border-border px-1 pb-4 pt-2">
          <div className="flex items-center justify-between gap-3">
            <h1 className="font-display text-xl font-black tracking-tight sm:text-2xl">Todos os produtos</h1>
          </div>

          <div className="space-y-3">
            <div
              role="group"
              aria-label="Categorias de produtos"
              className="-mx-1 flex min-w-0 snap-x snap-mandatory gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              <button
                type="button"
                aria-pressed={!selectedCategory}
                onClick={() => setSelectedCategory("")}
                className={`min-h-10 shrink-0 snap-start rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${!selectedCategory ? "border-primary bg-primary text-primary-foreground shadow-sm" : "border-border bg-card text-foreground hover:border-primary/50"}`}
              >
                Todas
              </button>
              {categories?.map((category) => (
                <button
                  key={category.id}
                  type="button"
                  aria-pressed={selectedCategory === category.slug}
                  onClick={() => { setSelectedCategory(category.slug); void recordAnonymousEvent({ event_type: "category_select", product_id: null, category_slug: category.slug }); setVisitorEvents(getLocalAnonymousEvents()); }}
                  className={`min-h-10 shrink-0 snap-start rounded-full border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${selectedCategory === category.slug ? "border-primary bg-primary text-primary-foreground shadow-sm" : "border-border bg-card text-foreground hover:border-primary/50"}`}
                >
                  {category.name}
                </button>
              ))}
            </div>

            <div className="grid min-w-0 grid-cols-2 items-start gap-2">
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
          </div>
        </section>

        {recommendedProducts.length > 0 && !products.isLoading && (
          <section aria-labelledby="personalized-recommendations" className="space-y-3 rounded-2xl border border-border bg-card/40 p-3 sm:p-4">
            <div>
              <h2 id="personalized-recommendations" className="font-display text-lg font-bold">Recomendados para si</h2>
              <p className="text-xs text-muted-foreground">Sugestões baseadas na sua actividade no Bazar do Bié neste dispositivo.</p>
            </div>
            <ProductGrid products={recommendedProducts} />
          </section>
        )}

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
