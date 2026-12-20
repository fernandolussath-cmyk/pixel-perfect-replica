import { createFileRoute } from "@tanstack/react-router";
import { seoHead, SITE_URL, SITE_NAME } from "@/lib/seo";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { EmptyState, ProductGrid } from "@/components/product-grid";
import { PRODUCT_SELECT, firstImage, useCategories, useMunicipalities, type ProductListItem } from "@/lib/queries";
import { ProvinceMunicipalitySelect } from "@/components/ProvinceMunicipalitySelect";
import { Button } from "@/components/ui/button";
import { RotateCcw } from "lucide-react";
import { useRecommendations } from "@/hooks/use-recommendations";
import { rankProducts } from "@/lib/recommendations";
import officialLogo from "@/assets/bazar-do-bie-logo-oficial.png.asset.json";

const PAGE_SIZE = 48;
const PRODUCT_IMAGE_BUCKET = "product-images";

async function loadInitialCatalog() {
  // The homepage loader runs during SSR, so real catalog cards and image URLs
  // are included in the first HTML response instead of appearing after hydration.
  const { data, error } = await supabase.from("products").select(PRODUCT_SELECT)
    .eq("status", "aprovado")
    .order("created_at", { ascending: false })
    .range(0, PAGE_SIZE - 1);
  if (error) throw error;

  const initialProducts = (data ?? []) as unknown as ProductListItem[];
  const initialSignedUrls: Record<string, string> = {};
  const objectPaths: string[] = [];
  const originalByObjectPath = new Map<string, string>();

  for (const product of initialProducts) {
    const original = firstImage(product);
    if (!original) continue;
    if (original.startsWith("http://") || original.startsWith("https://") || original.startsWith("data:")) {
      initialSignedUrls[original] = original;
      continue;
    }
    const objectPath = original.trim().replace(new RegExp("^/+", ""), "").replace(new RegExp("^" + PRODUCT_IMAGE_BUCKET + "/"), "");
    if (!originalByObjectPath.has(objectPath)) {
      objectPaths.push(objectPath);
      originalByObjectPath.set(objectPath, original);
    }
  }

  if (objectPaths.length) {
    // Product storage stays private. The public/anon policy only signs images
    // associated with approved products; unpublished seller uploads stay private.
    const { data: signed, error: signingError } = await supabase.storage
      .from(PRODUCT_IMAGE_BUCKET)
      .createSignedUrls(objectPaths, 60 * 60);
    if (!signingError) {
      for (const item of signed ?? []) {
        if (item.signedUrl && item.path) {
          const original = originalByObjectPath.get(item.path);
          if (original) initialSignedUrls[original] = item.signedUrl;
        }
      }
    }
  }

  return { initialProducts, initialSignedUrls };
}

export const Route = createFileRoute("/")({
  loader: loadInitialCatalog,
  head: () => {
    const head = seoHead({
      path: "/",
      title: "Bazar do Bié — alternativa angolana independente ao AliExpress",
      description: "Marketplace angolano independente para comprar produtos e encontrar serviços. Uma alternativa local ao AliExpress, com base no Bié e disponibilidade gradual conforme a localidade.",
    });
    return {
    ...head,
    meta: [
      ...head.meta,
      { property: "og:image", content: SITE_URL + officialLogo.url },
      { name: "twitter:image", content: SITE_URL + officialLogo.url },
    ],
    scripts: [{ type: "application/ld+json", children: JSON.stringify({ "@context": "https://schema.org", "@graph": [
      { "@type": "Organization", "@id": SITE_URL + "/#org", name: SITE_NAME, url: SITE_URL, logo: SITE_URL + "/bazar-do-bie-logo.svg", description: "Marketplace angolano independente e alternativa local ao AliExpress, com base no Bié e expansão operacional gradual. Huambo é o primeiro mercado de expansão; a disponibilidade depende da localidade. Não é afiliado ao AliExpress." },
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
  const { initialProducts, initialSignedUrls } = Route.useLoaderData();
  const { data: categories } = useCategories();
  const { data: municipalities } = useMunicipalities();
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedProvince, setSelectedProvince] = useState("");
  const [selectedMunicipality, setSelectedMunicipality] = useState("");
  const [condition, setCondition] = useState("");
  const [ordering, setOrdering] = useState("recommended");
  const { profile, recordCategory, recordLocation, clearPreferences } = useRecommendations();

  const PAGE_SIZE = 48;
  const products = useInfiniteQuery({
    queryKey: ["home-marketplace-products"],
    initialPageParam: 0,
    initialData: { pages: [initialProducts], pageParams: [0] },
    staleTime: 60_000,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase.from("products").select(PRODUCT_SELECT)
        .eq("status", "aprovado")
        .order("created_at", { ascending: false })
        .range(pageParam, pageParam + PAGE_SIZE - 1);
      if (error) throw error;
      return (data ?? []) as unknown as ProductListItem[];
    },
    getNextPageParam: (lastPage, _allPages, lastPageParam) =>
      lastPage.length === PAGE_SIZE ? lastPageParam + PAGE_SIZE : undefined,
  });
  const allProducts = products.data?.pages.flat() ?? [];

  const provinceMunicipalities = (municipalities ?? [])
    .filter((item) => !selectedProvince || item.province === selectedProvince)
    .map((item) => item.name);
  const visibleProducts = allProducts.filter((product) => {
    const matchesCategory = !selectedCategory || product.categories?.slug === selectedCategory;
    const productMunicipality = product.sellers?.municipality || product.location || "";
    const matchesLocation = selectedMunicipality
      ? productMunicipality.toLocaleLowerCase("pt") === selectedMunicipality.toLocaleLowerCase("pt")
      : !selectedProvince || provinceMunicipalities.some((name) => name.toLocaleLowerCase("pt") === productMunicipality.toLocaleLowerCase("pt"));
    const matchesCondition = !condition || product.condition === condition;
    return matchesCategory && matchesLocation && matchesCondition;
  });
  const orderedProducts = ordering === "recent"
    ? [...visibleProducts].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id))
    : rankProducts(visibleProducts, profile, Date.now());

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
                onClick={() => { setSelectedCategory(category.slug); recordCategory(category.slug); }}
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
                onChange={(municipality) => { setSelectedMunicipality(municipality); recordLocation(selectedProvince, municipality); }}
                onProvinceChange={(province) => { setSelectedProvince(province); setSelectedMunicipality(""); recordLocation(province, ""); }}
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

        <section className="space-y-3">
          <div className="flex items-center justify-end gap-2">
            <select aria-label="Ordenar produtos" value={ordering} onChange={(event) => setOrdering(event.target.value)} className="h-10 min-w-0 rounded-xl border border-border bg-card px-3 text-sm text-foreground">
              <option value="recommended">Recomendados para si</option>
              <option value="recent">Mais recentes</option>
            </select>
            <Button variant="ghost" size="icon" onClick={clearPreferences} aria-label="Apagar preferências de recomendações" title="Apagar interesses e localização guardados neste dispositivo">
              <RotateCcw className="size-4" />
            </Button>
          </div>
          {products.isLoading ? (
            <ProductSkeleton />
          ) : products.isError ? (
            <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-center">
              <p className="text-sm font-semibold text-destructive">Não foi possível carregar os produtos.</p>
              <button onClick={() => products.refetch()} className="mt-3 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold">Tentar novamente</button>
            </div>
          ) : visibleProducts.length ? (
            <>
              <ProductGrid products={orderedProducts} initialSignedUrls={initialSignedUrls} />
              {products.hasNextPage && (
                <div className="flex justify-center pt-3">
                  <Button variant="outline" onClick={() => products.fetchNextPage()} disabled={products.isFetchingNextPage}>
                    {products.isFetchingNextPage ? "A carregar..." : "Carregar mais produtos"}
                  </Button>
                </div>
              )}
            </>
          ) : (
            <EmptyState>Não encontrámos produtos com estes filtros.</EmptyState>
          )}
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
