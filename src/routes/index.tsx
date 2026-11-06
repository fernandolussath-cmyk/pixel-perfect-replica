import { createFileRoute, Link } from "@tanstack/react-router";
import { seoHead, SITE_URL, SITE_NAME } from "@/lib/seo";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { EmptyState, ProductGrid, Section } from "@/components/product-grid";
import { PRODUCT_SELECT, type ProductListItem } from "@/lib/queries";

export const Route = createFileRoute("/")({
  head: () => ({
    ...seoHead({
      path: "/",
      title: "Bazar do Bié — Compra e venda no Cuito e no Bié, Angola",
      description: "Compra e vende produtos no Bié. Encontra vendedores, serviços e soluções locais.",
    }),
    scripts: [{ type: "application/ld+json", children: JSON.stringify({ "@context": "https://schema.org", "@graph": [
      { "@type": "Organization", "@id": SITE_URL + "/#org", name: SITE_NAME, url: SITE_URL, logo: SITE_URL + "/bazar-do-bie-logo.svg", areaServed: { "@type": "AdministrativeArea", name: "Província do Bié, Angola" } },
      { "@type": "WebSite", "@id": SITE_URL + "/#website", name: SITE_NAME, url: SITE_URL, inLanguage: "pt-AO", publisher: { "@id": SITE_URL + "/#org" },
        potentialAction: { "@type": "SearchAction", target: SITE_URL + "/pesquisa?q={search_term_string}", "query-input": "required name=search_term_string" } },
    ] }) }],
  }),
  component: Index,
});

function Index() {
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

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-7xl space-y-8 px-3 py-4 pb-24 sm:px-5 sm:py-6 md:pb-8">
        <section className="flex items-center justify-between gap-3 border-b border-border/70 pb-4">
          <div>
            <h1 className="font-display text-2xl font-black tracking-tight sm:text-3xl">Produtos para ti</h1>
            <p className="mt-1 text-sm text-muted-foreground">Compra e vende no Bié.</p>
          </div>
          <Link to="/pesquisa" className="shrink-0 rounded-xl border border-border bg-card px-4 py-2.5 text-sm font-bold transition hover:border-primary/50">
            Ver todos →
          </Link>
        </section>

        <Section
          title="Acabaram de chegar"
          action={<Link to="/pesquisa" className="text-xs font-bold text-primary hover:underline sm:text-sm">Ver todos →</Link>}
        >
          {recent.isLoading ? (
            <EmptyState>A carregar produtos…</EmptyState>
          ) : recent.isError ? (
            <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-5 text-center">
              <p className="text-sm font-semibold text-destructive">Não foi possível carregar os produtos.</p>
              <p className="mt-1 text-xs text-muted-foreground">A ligação ao serviço de dados falhou. Os produtos não foram apagados por esta mensagem.</p>
              <button onClick={() => recent.refetch()} className="mt-3 rounded-lg border border-border bg-card px-4 py-2 text-sm font-semibold">Tentar novamente</button>
            </div>
          ) : recent.data && recent.data.length > 0 ? (
            <ProductGrid products={recent.data} />
          ) : (
            <EmptyState>Ainda não há produtos publicados. Seja o primeiro a vender no Bazar do Bié!</EmptyState>
          )}
        </Section>

        <Section
          title="Em destaque"
          action={<Link to="/pesquisa" className="text-xs font-bold text-primary hover:underline sm:text-sm">Explorar produtos →</Link>}
        >
          {best.data && best.data.length > 0 ? (
            <ProductGrid products={best.data} />
          ) : (
            <EmptyState>Os produtos mais vendidos vão aparecer aqui.</EmptyState>
          )}
        </Section>

        <section className="grid gap-4 border-t border-border/70 pt-8 md:grid-cols-2">
          <article className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-7">
            <span className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Para vendedores</span>
            <h2 className="mt-2 font-display text-2xl font-extrabold leading-tight sm:text-3xl">Tens algo para vender?</h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">Publica os teus produtos e encontra compradores no Bié.</p>
            <Link to="/auth" className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 py-3 text-sm font-extrabold text-primary-foreground shadow-lg transition hover:brightness-110">Começar a vender <span className="ml-2" aria-hidden="true">→</span></Link>
          </article>

          <article className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-7">
            <span className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Para prestadores</span>
            <h2 className="mt-2 font-display text-2xl font-extrabold leading-tight sm:text-3xl">Prestas algum serviço?</h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">Apresenta o teu serviço, preços e contactos para clientes próximos.</p>
            <Link to="/servicos" className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 px-5 py-3 text-sm font-extrabold text-primary transition hover:bg-primary/15">Ver serviços <span className="ml-2" aria-hidden="true">→</span></Link>
          </article>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
