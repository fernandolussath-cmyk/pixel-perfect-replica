import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Instagram, Truck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { EmptyState, ProductGrid, Section } from "@/components/product-grid";
import { PRODUCT_SELECT, useCategories, useSiteSettings, type ProductListItem } from "@/lib/queries";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Bazar do Bié — Produtos e serviços no Bié" },
      { name: "description", content: "Encontre produtos e profissionais independentes na Província do Bié." },
      { property: "og:title", content: "Bazar do Bié — Produtos e serviços no Bié" },
      { property: "og:description", content: "Encontre produtos e profissionais independentes na Província do Bié." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const { data: categories } = useCategories();
  const { data: settings } = useSiteSettings();
  const recent = useQuery({
    queryKey: ["home-recent"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select(PRODUCT_SELECT)
        .eq("status", "aprovado")
        .order("created_at", { ascending: false })
        .limit(12);
      if (error) throw error;
      return data as unknown as ProductListItem[];
    },
  });
  const best = useQuery({
    queryKey: ["home-best"],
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

  const categoryIcons = ["📱", "👕", "🏠", "🚗", "💄", "⚽", "🛒", "🌾"];

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-7xl space-y-8 px-3 py-4 sm:px-5 sm:py-6">
        <section className="relative isolate overflow-hidden rounded-[1.75rem] border border-primary/20 bg-gradient-to-br from-primary/20 via-card to-card p-5 shadow-xl shadow-black/10 sm:p-8 lg:p-10">
          <div className="pointer-events-none absolute -right-16 -top-20 -z-10 h-64 w-64 rounded-full bg-primary/15 blur-3xl" />
          <div className="pointer-events-none absolute bottom-0 right-1/4 -z-10 h-36 w-36 rounded-full bg-cyan-400/10 blur-3xl" />
          <div className="grid items-center gap-6 md:grid-cols-[1.05fr_0.95fr] lg:gap-8">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-background/60 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.15em] text-primary">
                <span className="h-2 w-2 rounded-full bg-primary" /> O mercado local, num só lugar
              </span>
              <h1 className="mt-4 max-w-xl font-display text-3xl font-black leading-[1.08] tracking-tight sm:text-4xl lg:text-5xl">
                Descobre bons negócios <span className="text-primary">perto de ti.</span>
              </h1>
              <p className="mt-4 max-w-lg text-sm leading-6 text-muted-foreground sm:text-base">
                Descobre produtos, encontra profissionais e fala diretamente com vendedores e prestadores de serviços da província do Bié.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link to="/pesquisa" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-extrabold text-primary-foreground shadow-lg shadow-primary/15 transition hover:-translate-y-0.5">
                  Explorar produtos <span aria-hidden="true">→</span>
                </Link>
                <Link to="/servicos" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-background/70 px-5 py-3 text-sm font-bold transition hover:border-primary/50">
                  Encontrar serviços
                </Link>
                <Link to="/auth" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-background/70 px-5 py-3 text-sm font-bold transition hover:border-primary/50">
                  Anunciar
                </Link>
              </div>
              <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-muted-foreground sm:text-sm">
                <span className="inline-flex items-center gap-2"><span className="text-primary">✓</span> Vendedores locais</span>
                <span className="inline-flex items-center gap-2"><span className="text-primary">✓</span> Contacto direto</span>
                <span className="inline-flex items-center gap-2"><span className="text-primary">✓</span> Compra e venda simples</span>
              </div>
            </div>
            <div className="relative min-w-0">
              <div className="group relative aspect-[4/3] overflow-hidden rounded-[1.5rem] border border-white/20 bg-slate-900 shadow-2xl shadow-black/25 sm:rounded-[2rem]">
                <img
                  src="/images/praca-central-bie.webp"
                  alt="Vista da praça central e dos edifícios da cidade do Bié, Angola"
                  className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-[1.03]"
                  loading="eager"
                  fetchPriority="high"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/10 to-slate-950/10" />
                <div className="absolute left-4 top-4 inline-flex items-center gap-2 rounded-full border border-white/25 bg-slate-950/45 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-white shadow-lg backdrop-blur-md sm:left-5 sm:top-5 sm:text-xs">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" /> Bié, Angola
                </div>
                <div className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-3 sm:inset-x-5 sm:bottom-5">
                  <div className="max-w-xs text-white">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/75 sm:text-xs">A nossa terra. As nossas oportunidades.</p>
                    <p className="mt-1 font-display text-xl font-black leading-tight sm:text-2xl">O Bié mais perto de ti.</p>
                  </div>
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/25 bg-white/15 text-xl text-white backdrop-blur-md transition group-hover:translate-x-1">↗</span>
                </div>
              </div>
              <div className="pointer-events-none absolute -bottom-3 -right-2 -z-10 h-24 w-24 rounded-full bg-primary/25 blur-2xl sm:-bottom-5 sm:-right-4 sm:h-32 sm:w-32" />
            </div>
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Explorar</p>
              <h2 className="mt-1 font-display text-xl font-black sm:text-2xl">Comprar por categoria</h2>
              <p className="mt-1 text-sm text-muted-foreground">Encontra rapidamente o que procuras.</p>
            </div>
            <Link to="/pesquisa" className="shrink-0 text-xs font-bold text-primary hover:underline sm:text-sm">Ver tudo →</Link>
          </div>
          {(categories ?? []).length > 0 ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {(categories ?? []).map((c, i) => (
                <Link
                  key={c.id}
                  to="/pesquisa"
                  search={{ cat: c.slug }}
                  className="group flex min-h-24 items-center gap-3 rounded-2xl border border-border bg-card/80 p-3 transition duration-200 hover:-translate-y-0.5 hover:border-primary/50 hover:bg-primary/[0.06] sm:min-h-28 sm:flex-col sm:items-start sm:justify-between sm:p-4"
                >
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-secondary text-2xl transition group-hover:bg-primary/15">{categoryIcons[i % categoryIcons.length]}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block line-clamp-2 text-sm font-bold leading-snug">{c.name}</span>
                    <span className="mt-1 hidden text-xs text-muted-foreground sm:block">Explorar produtos <span className="text-primary">↗</span></span>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-card/60 p-4 text-sm text-muted-foreground">As categorias vão aparecer aqui assim que estiverem disponíveis.</div>
          )}
        </section>

        <section className="overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-r from-primary/10 via-card to-card p-4 sm:flex sm:items-center sm:justify-between sm:p-5">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/15 text-xl">✨</span>
            <div>
              <h2 className="font-display font-extrabold">Tens algo para vender?</h2>
              <p className="mt-1 text-sm text-muted-foreground">Publica o teu produto e chega a pessoas que procuram comprar no Bié.</p>
            </div>
          </div>
          <Link to="/auth" className="mt-4 inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl bg-primary px-4 py-2 text-sm font-extrabold text-primary-foreground sm:mt-0">Começar a vender →</Link>
        </section>

        <section className="overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-r from-cyan-500/10 via-card to-card p-4 sm:flex sm:items-center sm:justify-between sm:p-5">
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/15 text-xl">🧰</span>
            <div>
              <h2 className="font-display font-extrabold">Também prestas serviços?</h2>
              <p className="mt-1 text-sm text-muted-foreground">Barbeiros, costureiras, técnicos, eletricistas e outros profissionais podem mostrar trabalhos, preços, contacto e se fazem deslocações.</p>
            </div>
          </div>
          <Link to="/servicos" className="mt-4 inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl bg-primary px-4 py-2 text-sm font-extrabold text-primary-foreground sm:mt-0">Explorar serviços →</Link>
        </section>

        <Section
          title="Acabaram de chegar"
          action={<Link to="/pesquisa" className="text-xs font-bold text-primary hover:underline sm:text-sm">Ver todos →</Link>}
        >
          {recent.isLoading ? (
            <EmptyState>A carregar produtos…</EmptyState>
          ) : recent.data && recent.data.length > 0 ? (
            <ProductGrid products={recent.data} />
          ) : (
            <EmptyState>Ainda não há produtos publicados. Seja o primeiro a vender no Bazar do Bié!</EmptyState>
          )}
        </Section>

        <Section
          title="Em destaque"
          action={<Link to="/pesquisa" className="text-xs font-bold text-primary hover:underline sm:text-sm">Explorar catálogo →</Link>}
        >
          {best.data && best.data.length > 0 ? (
            <ProductGrid products={best.data} />
          ) : (
            <EmptyState>Os produtos mais vendidos vão aparecer aqui à medida que a comunidade cresce.</EmptyState>
          )}
        </Section>

        <section className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-border bg-card p-4">
            <Truck className="h-5 w-5 text-primary" />
            <p className="mt-2 font-display font-bold">Entrega</p>
            <p className="text-sm text-muted-foreground">
              {settings?.delivery_note ?? "Entregas em locais públicos/combinados entre comprador e vendedor."}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-card p-4">
            <Instagram className="h-5 w-5 text-primary" />
            <p className="mt-2 font-display font-bold">Instagram do Bazar do Bié</p>
            {settings?.instagram_url ? (
              <a
                href={settings.instagram_url}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex rounded-xl bg-primary px-3 py-1.5 text-sm font-bold text-primary-foreground"
              >
                Visitar página oficial
              </a>
            ) : (
              <p className="text-sm text-muted-foreground">Em breve.</p>
            )}
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
