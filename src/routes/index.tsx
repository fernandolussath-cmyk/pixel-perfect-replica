import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { seoHead, SITE_URL, SITE_NAME } from "@/lib/seo";
import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import {
  Apple,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  BriefcaseBusiness,
  CarFront,
  Footprints,
  Grid2X2,
  Laptop,
  MapPin,
  MoreHorizontal,
  Package,
  Refrigerator,
  Search,
  Shirt,
  ShoppingBag,
  Smartphone,
  Sofa,
  Sparkles,
  Sprout,
  Store,
  Truck,
  Wheat,
  Wrench,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { EmptyState, ProductGrid } from "@/components/product-grid";
import { PRODUCT_SELECT, useCategories, type ProductListItem } from "@/lib/queries";

export const Route = createFileRoute("/")({
  head: () => ({
    ...seoHead({
      path: "/",
      title: "Bazar do Bié — Compra e venda no Cuito e no Bié, Angola",
      description: "Descobre produtos, serviços e vendedores locais na Província do Bié. Compra e vende no Bazar do Bié.",
    }),
    scripts: [{ type: "application/ld+json", children: JSON.stringify({ "@context": "https://schema.org", "@graph": [
      { "@type": "Organization", "@id": SITE_URL + "/#org", name: SITE_NAME, url: SITE_URL, logo: SITE_URL + "/bazar-do-bie-logo.svg", areaServed: { "@type": "AdministrativeArea", name: "Província do Bié, Angola" } },
      { "@type": "WebSite", "@id": SITE_URL + "/#website", name: SITE_NAME, url: SITE_URL, inLanguage: "pt-AO", publisher: { "@id": SITE_URL + "/#org" },
        potentialAction: { "@type": "SearchAction", target: SITE_URL + "/pesquisa?q={search_term_string}", "query-input": "required name=search_term_string" } },
    ] }) }],
  }),
  component: Index,
});

function CategoryIcon({ slug }: { slug: string }) {
  const iconClass = "h-5 w-5";
  switch (slug) {
    case "comesticos":
    case "beleza":
      return <Sparkles className={iconClass} />;
    case "produtos-do-campo":
      return <Sprout className={iconClass} />;
    case "eletronicos":
    case "computadores":
      return <Laptop className={iconClass} />;
    case "telefones":
      return <Smartphone className={iconClass} />;
    case "roupas":
      return <Shirt className={iconClass} />;
    case "calcados":
      return <Footprints className={iconClass} />;
    case "moveis":
      return <Sofa className={iconClass} />;
    case "eletrodomesticos":
      return <Refrigerator className={iconClass} />;
    case "alimentos":
      return <Apple className={iconClass} />;
    case "automoveis":
      return <CarFront className={iconClass} />;
    case "agricultura":
      return <Wheat className={iconClass} />;
    case "servicos":
      return <Wrench className={iconClass} />;
    default:
      return <Package className={iconClass} />;
  }
}

function ProductSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="overflow-hidden rounded-2xl border border-border bg-card">
          <div className="aspect-[1.45/1] animate-pulse bg-secondary" />
          <div className="space-y-2 p-3">
            <div className="h-3 w-4/5 animate-pulse rounded bg-secondary" />
            <div className="h-4 w-2/5 animate-pulse rounded bg-secondary" />
            <div className="h-3 w-1/3 animate-pulse rounded bg-secondary" />
          </div>
        </div>
      ))}
    </div>
  );
}

function Index() {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState("");
  const categories = useCategories();
  const recent = useQuery({
    queryKey: ["home-recent"],
    staleTime: 2 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select(PRODUCT_SELECT)
        .eq("status", "aprovado")
        .order("created_at", { ascending: false })
        .limit(8);
      if (error) throw error;
      return data as unknown as ProductListItem[];
    },
  });

  const best = useQuery({
    queryKey: ["home-best"],
    staleTime: 2 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select(PRODUCT_SELECT)
        .in("status", ["aprovado", "vendido"])
        .gt("sold_count", 0)
        .order("sold_count", { ascending: false })
        .limit(8);
      if (error) throw error;
      return data as unknown as ProductListItem[];
    },
  });

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate({ to: "/pesquisa", search: { q: searchTerm.trim() || undefined } });
  }

  const visibleCategories = categories.data?.slice(0, 8) ?? [];

  return (
    <div className="min-h-screen overflow-x-hidden bg-background">
      <SiteHeader showSearch={false} />

      <main className="mx-auto max-w-7xl space-y-12 px-3 pb-28 pt-5 sm:space-y-16 sm:px-5 sm:pt-7 md:pb-12">
        <section className="relative isolate overflow-hidden rounded-[2rem] border border-slate-700/60 bg-[#0c192b] text-white shadow-[0_24px_70px_rgba(2,6,23,0.18)]">
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-36 h-[26rem] w-[26rem] rounded-full bg-orange-500/20 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 left-[28%] h-80 w-80 rounded-full bg-cyan-400/10 blur-3xl" />
          <div className="relative grid items-center gap-8 px-5 py-9 sm:px-9 sm:py-12 lg:grid-cols-[1.08fr_0.92fr] lg:gap-5 lg:px-14 lg:py-14">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.07] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-orange-200 sm:text-xs">
                <MapPin className="h-3.5 w-3.5" />
                O mercado digital do Bié
              </div>
              <h1 className="mt-5 max-w-[14ch] font-display text-[2.45rem] font-black leading-[1.04] tracking-[-0.045em] sm:text-5xl lg:text-[3.65rem]">
                O que procuras, <span className="text-orange-400">está mais perto.</span>
              </h1>
              <p className="mt-4 max-w-xl text-sm leading-6 text-slate-300 sm:text-base sm:leading-7">
                Descobre produtos, encontra serviços e faz bons negócios com pessoas e empresas da Província do Bié.
              </p>

              <form onSubmit={submitSearch} className="mt-7 flex flex-col gap-2 rounded-2xl bg-white p-2 shadow-2xl shadow-black/20 sm:flex-row">
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
                  <input
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    placeholder="O que procuras hoje?"
                    aria-label="Pesquisar produtos e vendedores"
                    className="h-12 w-full rounded-xl bg-transparent pl-11 pr-3 text-sm font-medium text-slate-900 outline-none placeholder:text-slate-400 focus:ring-2 focus:ring-orange-200"
                  />
                </div>
                <button type="submit" className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-orange-500 px-6 text-sm font-extrabold text-slate-950 transition hover:bg-orange-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-300 focus-visible:ring-offset-2">
                  Pesquisar <ArrowRight className="h-4 w-4" />
                </button>
              </form>

              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
                <span className="font-semibold text-slate-300">Explora:</span>
                <Link to="/pesquisa" search={{ cat: "telefones" }} className="transition hover:text-orange-300">Telefones</Link>
                <Link to="/pesquisa" search={{ cat: "eletrodomesticos" }} className="transition hover:text-orange-300">Casa</Link>
                <Link to="/pesquisa" search={{ cat: "roupas" }} className="transition hover:text-orange-300">Moda</Link>
                <Link to="/pesquisa" search={{ cat: "agricultura" }} className="transition hover:text-orange-300">Agricultura</Link>
              </div>
            </div>

            <div className="relative mx-auto hidden aspect-square w-full max-w-[390px] items-center justify-center lg:flex">
              <div aria-hidden="true" className="absolute inset-8 rounded-full border border-white/10" />
              <div aria-hidden="true" className="absolute inset-14 rounded-full border border-dashed border-white/15" />
              <div aria-hidden="true" className="absolute h-64 w-64 rounded-full bg-gradient-to-br from-orange-400/35 via-orange-500/10 to-cyan-300/10 blur-2xl" />
              <div className="relative flex h-52 w-52 rotate-[-7deg] items-center justify-center rounded-[2.5rem] border border-white/20 bg-gradient-to-br from-orange-400 to-orange-600 shadow-[0_28px_75px_rgba(249,115,22,0.28)]">
                <ShoppingBag className="h-24 w-24 text-slate-950" strokeWidth={1.5} />
                <span className="absolute -right-4 -top-4 flex h-12 w-12 rotate-[12deg] items-center justify-center rounded-2xl border border-white/40 bg-white text-orange-600 shadow-xl">
                  <BadgeCheck className="h-6 w-6" />
                </span>
              </div>
              <div className="absolute right-0 top-[18%] flex items-center gap-3 rounded-2xl border border-white/10 bg-slate-900/85 px-4 py-3 shadow-xl backdrop-blur">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-400/15 text-emerald-300"><Store className="h-5 w-5" /></span>
                <span><strong className="block text-sm font-bold">Comércio local</strong><span className="text-[11px] text-slate-400">Perto de ti</span></span>
              </div>
              <div className="absolute bottom-[13%] left-0 flex items-center gap-3 rounded-2xl border border-white/10 bg-slate-900/85 px-4 py-3 shadow-xl backdrop-blur">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-400/15 text-cyan-300"><Truck className="h-5 w-5" /></span>
                <span><strong className="block text-sm font-bold">Mais oportunidades</strong><span className="text-[11px] text-slate-400">Num só lugar</span></span>
              </div>
              <div className="absolute bottom-3 right-[17%] rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-widest text-orange-200">
                Feito para o Bié
              </div>
            </div>
          </div>
          <div className="relative grid grid-cols-3 border-t border-white/10 bg-white/[0.035] px-3 py-4 sm:px-8">
            <div className="flex items-center justify-center gap-2 text-center text-[10px] font-semibold text-slate-300 sm:text-xs"><BadgeCheck className="hidden h-4 w-4 text-orange-300 sm:block" />Compra e venda local</div>
            <div className="flex items-center justify-center gap-2 border-x border-white/10 text-center text-[10px] font-semibold text-slate-300 sm:text-xs"><Search className="hidden h-4 w-4 text-orange-300 sm:block" />Pesquisa simples</div>
            <div className="flex items-center justify-center gap-2 text-center text-[10px] font-semibold text-slate-300 sm:text-xs"><MapPin className="hidden h-4 w-4 text-orange-300 sm:block" />Na Província do Bié</div>
          </div>
        </section>

        <section className="space-y-5">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary sm:text-xs">Encontra mais depressa</p>
              <h2 className="mt-1 font-display text-2xl font-black tracking-tight sm:text-3xl">Explora por categoria</h2>
              <p className="mt-1 text-xs text-muted-foreground sm:text-sm">Tudo organizado para facilitar a tua escolha.</p>
            </div>
            <Link to="/pesquisa" className="mb-1 inline-flex shrink-0 items-center gap-1 text-xs font-bold text-primary transition hover:gap-2 sm:text-sm">
              Ver tudo <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>

          {categories.isLoading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
              {Array.from({ length: 8 }).map((_, index) => <div key={index} className="h-28 animate-pulse rounded-2xl border border-border bg-card" />)}
            </div>
          ) : visibleCategories.length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-8">
              {visibleCategories.map((category) => (
                <Link
                  key={category.id}
                  to="/pesquisa"
                  search={{ cat: category.slug }}
                  className="group flex min-h-28 flex-col items-start justify-between rounded-2xl border border-border/80 bg-card p-3.5 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-primary/40 hover:shadow-lg hover:shadow-black/5 sm:p-4"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-primary-foreground">
                    <CategoryIcon slug={category.slug} />
                  </span>
                  <span className="mt-3 line-clamp-2 text-xs font-bold leading-4 text-card-foreground sm:text-sm">{category.name}</span>
                </Link>
              ))}
            </div>
          ) : (
            <EmptyState>As categorias estarão disponíveis em breve.</EmptyState>
          )}
        </section>

        <section className="space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary sm:text-xs">Novidades no marketplace</p>
              <h2 className="mt-1 font-display text-2xl font-black tracking-tight sm:text-3xl">Acabaram de chegar</h2>
              <p className="mt-1 text-xs text-muted-foreground sm:text-sm">Descobre os anúncios mais recentes dos vendedores locais.</p>
            </div>
            <Link to="/pesquisa" className="inline-flex items-center gap-1 text-xs font-bold text-primary transition hover:gap-2 sm:text-sm">
              Explorar produtos <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {recent.isLoading ? (
            <ProductSkeleton />
          ) : recent.isError ? (
            <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-center">
              <p className="text-sm font-semibold text-destructive">Não foi possível carregar os produtos.</p>
              <p className="mt-1 text-xs text-muted-foreground">A ligação ao serviço de dados falhou. Os anúncios continuam guardados; tenta novamente.</p>
              <button onClick={() => recent.refetch()} className="mt-3 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-semibold">Tentar novamente</button>
            </div>
          ) : recent.data && recent.data.length > 0 ? (
            <ProductGrid products={recent.data} />
          ) : (
            <EmptyState>Ainda não há produtos publicados. Sê o primeiro a anunciar no Bazar do Bié.</EmptyState>
          )}
        </section>

        {best.data && best.data.length > 0 && (
          <section className="space-y-5">
            <div className="flex items-end justify-between gap-4">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary sm:text-xs">Escolhas populares</p>
                <h2 className="mt-1 font-display text-2xl font-black tracking-tight sm:text-3xl">Produtos em destaque</h2>
              </div>
              <Link to="/pesquisa" className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:gap-2 sm:text-sm">Ver mais <ArrowRight className="h-4 w-4" /></Link>
            </div>
            <ProductGrid products={best.data} />
          </section>
        )}

        <section className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
          <article className="relative isolate overflow-hidden rounded-[1.75rem] border border-orange-500/20 bg-gradient-to-br from-orange-500/15 via-orange-500/5 to-transparent p-6 sm:p-8">
            <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-16 h-56 w-56 rounded-full bg-orange-400/15 blur-3xl" />
            <div className="relative max-w-xl">
              <span className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-primary sm:text-xs"><Store className="h-4 w-4" /> Para vendedores</span>
              <h2 className="mt-3 font-display text-2xl font-black leading-tight tracking-tight sm:text-3xl">O teu próximo cliente pode estar aqui.</h2>
              <p className="mt-2 max-w-lg text-sm leading-6 text-muted-foreground">Apresenta os teus produtos a pessoas que procuram comprar na Província do Bié.</p>
              <Link to="/auth" className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-extrabold text-primary-foreground shadow-lg shadow-primary/15 transition hover:brightness-110">
                Começar a vender <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </article>

          <article className="flex flex-col justify-between gap-5 rounded-[1.75rem] border border-border bg-card p-6 sm:p-8">
            <div>
              <span className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-primary sm:text-xs"><BriefcaseBusiness className="h-4 w-4" /> Mais do que produtos</span>
              <h2 className="mt-3 font-display text-2xl font-black leading-tight tracking-tight sm:text-3xl">Também precisas de um serviço?</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">Encontra profissionais e soluções para o dia a dia, sem sair do marketplace.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/servicos" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-bold transition hover:border-primary/40 hover:text-primary">
                Explorar serviços <ArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/mototaxi" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-bold transition hover:border-primary/40 hover:text-primary">
                Transporte <CarFront className="h-4 w-4" />
              </Link>
            </div>
          </article>
        </section>

        <section className="rounded-[1.75rem] border border-border bg-card px-5 py-7 sm:px-8 sm:py-9">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary sm:text-xs">O Bié mais conectado</p>
            <h2 className="mt-2 font-display text-2xl font-black tracking-tight sm:text-3xl">Compra local. Vende local. Cresce local.</h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">O Bazar do Bié aproxima pessoas, vendedores e prestadores de serviços num único espaço digital.</p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Link to="/pesquisa" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-extrabold text-primary-foreground transition hover:brightness-110">
                Explorar o marketplace <ArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/auth" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-background px-5 py-3 text-sm font-bold transition hover:border-primary/40">
                Criar conta <Store className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
