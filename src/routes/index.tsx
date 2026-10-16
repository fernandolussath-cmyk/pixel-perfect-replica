import { createFileRoute, Link } from "@tanstack/react-router";
import { seoHead, SITE_URL, SITE_NAME } from "@/lib/seo";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Instagram, Truck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { EmptyState, ProductGrid, Section } from "@/components/product-grid";
import { PRODUCT_SELECT, useCategories, useSiteSettings, type ProductListItem } from "@/lib/queries";

export const Route = createFileRoute("/")({
  head: () => ({
    ...seoHead({ path: "/", title: "Bazar do Bié — Compra e venda no Cuito e no Bié, Angola", description: "Marketplace local da Província do Bié: compra e vende produtos, encontra serviços e pede mototáxi no Cuito. Contacto direto com vendedores locais." }),
    scripts: [{ type: "application/ld+json", children: JSON.stringify({ "@context": "https://schema.org", "@graph": [
        { "@type": "Organization", "@id": SITE_URL + "/#org", name: SITE_NAME, url: SITE_URL, logo: SITE_URL + "/bazar-do-bie-logo.svg", areaServed: { "@type": "AdministrativeArea", name: "Província do Bié, Angola" } },
        { "@type": "WebSite", "@id": SITE_URL + "/#website", name: SITE_NAME, url: SITE_URL, inLanguage: "pt-AO", publisher: { "@id": SITE_URL + "/#org" },
          potentialAction: { "@type": "SearchAction", target: SITE_URL + "/pesquisa?q={search_term_string}", "query-input": "required name=search_term_string" } },
      ] }) }],
  }),

  component: Index,
});

function Index() {
  const { data: categories } = useCategories();
  const { data: settings } = useSiteSettings();
  const homepageAds = useQuery({
    queryKey: ["homepage-ads"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("homepage_ads")
        .select("id,storage_path,position")
        .eq("active", true)
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []).map((ad: any) => ({
        ...ad,
        imageUrl: supabase.storage.from("homepage-ads").getPublicUrl(ad.storage_path).data.publicUrl,
      }));
    },
    staleTime: 30_000,
  });
  const [homepageAdIndex, setHomepageAdIndex] = useState(0);
  const homepageAdCount = homepageAds.data?.length ?? 0;
  useEffect(() => {
    if (homepageAdCount < 2) {
      setHomepageAdIndex(0);
      return;
    }
    const timer = window.setInterval(() => {
      setHomepageAdIndex((current) => (current + 1) % homepageAdCount);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [homepageAdCount]);
  const activeHomepageAdIndex = homepageAdCount ? homepageAdIndex % homepageAdCount : 0;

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

  const categoryImageFor = (name: string, slug: string) => {
    const key = `${name} ${slug}`.normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase();
    const photos: [RegExp, string, string][] = [
      [/servic|barbe|cabeleire|costur|eletricista|canalizador|mecanico|profissional/, "photo-1503951914875-452162b0f3f1", "Profissional a prestar um serviço"],
      [/telemovel|telefone|smartphone|mobile/, "photo-1511707171634-5f897ff02aa9", "Telemóvel"],
      [/computador|informatica|portatil|laptop/, "photo-1496181133206-80ce9b88a853", "Computador portátil"],
      [/eletronic|electron|audio|tv|televis|camera/, "photo-1519389950473-47ba0277781c", "Equipamentos eletrónicos"],
      [/roupa|vestuario|moda|calcado|sapato|tenis|camisa/, "photo-1521572163474-6864f9cf17ab", "Roupa"],
      [/eletrodomest|cozinha|frigorifico|fogao|maquina de lavar/, "photo-1556911220-e15b29be8c8f", "Eletrodomésticos e cozinha"],
      [/automovel|carro|moto|motociclo|veiculo|pecas auto/, "photo-1492144534655-ae79c964c9d7", "Automóvel"],
      [/acessorio|relogio|joia|bijuteria|bolsa|mala|oculos/, "photo-1523275335684-37898b6baf30", "Acessórios"],
      [/beleza|cosmet|maquilhagem|perfume|cuidados pessoais/, "photo-1596462502278-27bfdc403348", "Produtos de beleza"],
      [/agric|fazenda|pecuaria|sement|ferramentas agricolas/, "photo-1500382017468-9049fed747ef", "Agricultura e campos"],
      [/casa|mobili|decor|moveis|jardim/, "photo-1555041469-a586c61ea9bc", "Mobiliário para casa"],
      [/desporto|esporte|fitness|ginastica|futebol/, "photo-1461896836934-ffe607ba8211", "Desporto"],
      [/alimento|comida|mercearia|bebida|supermercado/, "photo-1546069901-ba9599a7e63c", "Alimentos"],
      [/livro|papelaria|escolar|educa/, "photo-1544947950-fa07a98d237f", "Livros e material escolar"],
      [/construc|obra|material de construc|ferramenta/, "photo-1504307651254-35680f356dfd", "Construção e ferramentas"],
      [/crianca|bebe|brinquedo|infantil/, "photo-1516627145497-ae6968895b74", "Artigos infantis"],
    ];
    const match = photos.find(([pattern]) => pattern.test(key));
    const photo = match ?? [/./, "photo-1472851294608-062f824d29cc", "Produtos variados"] as [RegExp, string, string];
    return { src: `https://images.unsplash.com/${photo[1]}?auto=format&fit=crop&w=720&q=82`, alt: photo[2] };
  };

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
                <Link to="/alimentacao" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-emerald-600/40 bg-emerald-600/10 px-5 py-3 text-sm font-extrabold text-emerald-700 transition hover:bg-emerald-600/20 dark:text-emerald-300">
                  🍽️ Bazar do Bié Alimentação <span aria-hidden="true">→</span>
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
                {homepageAdCount > 0 ? (
                  homepageAds.data!.map((ad: any, index: number) => (
                    <img
                      key={ad.id}
                      src={ad.imageUrl}
                      alt="Publicidade do Bazar do Bié"
                      className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ${index === activeHomepageAdIndex ? "opacity-100" : "opacity-0"}`}
                      loading={index === activeHomepageAdIndex ? "eager" : "lazy"}
                      fetchPriority={index === activeHomepageAdIndex ? "high" : "auto"}
                    />
                  ))
                ) : (
                  <img
                    src="/images/praca-central-bie.webp"
                    alt="Vista da praça central e dos edifícios da cidade do Bié, Angola"
                    className="absolute inset-0 h-full w-full object-cover transition duration-700 group-hover:scale-[1.03]"
                    loading="eager"
                    fetchPriority="high"
                  />
                )}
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
              {(categories ?? []).map((c) => (
                <Link
                  key={c.id}
                  to="/pesquisa"
                  search={{ cat: c.slug }}
                  className="group relative isolate min-h-36 overflow-hidden rounded-2xl border border-border bg-card text-left shadow-sm transition duration-300 hover:-translate-y-1 hover:border-primary/50 hover:shadow-xl sm:min-h-44"
                >
                  <img
                    src={categoryImageFor(c.name, c.slug).src}
                    alt={categoryImageFor(c.name, c.slug).alt}
                    loading="lazy"
                    className="absolute inset-0 -z-20 h-full w-full object-cover transition duration-500 group-hover:scale-105"
                  />
                  <span className="absolute inset-0 -z-10 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-slate-950/5 transition group-hover:from-slate-950/95" />
                  <span className="absolute inset-x-3 bottom-3 text-white sm:inset-x-4 sm:bottom-4">
                    <span className="block line-clamp-2 text-sm font-extrabold leading-snug drop-shadow sm:text-base">{c.name}</span>
                    <span className="mt-1 block text-[11px] font-semibold text-white/80 sm:text-xs">Explorar categoria ↗</span>
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-border bg-card/60 p-4 text-sm text-muted-foreground">As categorias vão aparecer aqui assim que estiverem disponíveis.</div>
          )}
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <article className="group relative isolate flex min-h-[270px] flex-col justify-end overflow-hidden rounded-3xl border border-border bg-slate-950 p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl sm:min-h-[320px] sm:p-7">
            <img
              src="https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=1200&q=85"
              alt="Atendimento presencial numa loja, com vendedor a ajudar um cliente"
              loading="lazy"
              className="absolute inset-0 -z-20 h-full w-full object-cover transition duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-slate-950/95 via-slate-950/55 to-slate-950/10" />
            <span className="mb-3 inline-flex w-fit items-center rounded-full border border-white/25 bg-white/15 px-3 py-1 text-xs font-bold text-white backdrop-blur-sm">PARA VENDEDORES</span>
            <h2 className="max-w-md font-display text-2xl font-extrabold leading-tight text-white sm:text-3xl">Tens algo para vender?</h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-white/85 sm:text-base">Mostra os teus produtos, encontra compradores e faz crescer o teu negócio no Bié.</p>
            <Link to="/auth" className="mt-5 inline-flex min-h-11 w-fit items-center justify-center rounded-xl bg-primary px-5 py-3 text-sm font-extrabold text-primary-foreground shadow-lg transition hover:brightness-110">Começar a vender <span className="ml-2" aria-hidden="true">→</span></Link>
          </article>

          <article className="group relative isolate flex min-h-[270px] flex-col justify-end overflow-hidden rounded-3xl border border-border bg-slate-950 p-5 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl sm:min-h-[320px] sm:p-7">
            <img
              src="https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=1200&q=85"
              alt="Barbeiro a prestar um serviço a um cliente dentro de uma barbearia"
              loading="lazy"
              className="absolute inset-0 -z-20 h-full w-full object-cover object-center transition duration-700 group-hover:scale-105"
            />
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-slate-950/95 via-slate-950/55 to-slate-950/10" />
            <span className="mb-3 inline-flex w-fit items-center rounded-full border border-white/25 bg-white/15 px-3 py-1 text-xs font-bold text-white backdrop-blur-sm">PARA PRESTADORES DE SERVIÇOS</span>
            <h2 className="max-w-md font-display text-2xl font-extrabold leading-tight text-white sm:text-3xl">Também prestas serviços?</h2>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-white/85 sm:text-base">Apresenta o teu trabalho, os preços, os contactos e informa se fazes deslocações.</p>
            <Link to="/servicos" className="mt-5 inline-flex min-h-11 w-fit items-center justify-center rounded-xl bg-white px-5 py-3 text-sm font-extrabold text-slate-950 shadow-lg transition hover:bg-white/90">Ver serviços <span className="ml-2" aria-hidden="true">→</span></Link>
          </article>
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
