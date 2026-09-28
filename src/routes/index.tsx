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
      { title: "Bazar do Bié — Compra e venda no Bié" },
      { name: "description", content: "Marketplace local da Província do Bié: compra e venda de diversos produtos." },
      { property: "og:title", content: "Bazar do Bié — Compra e venda no Bié" },
      { property: "og:description", content: "Marketplace local da Província do Bié: compra e venda de diversos produtos." },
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

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-6xl space-y-8 px-4 py-5">
        <section className="glass rounded-3xl border border-border p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary">Província do Bié</p>
          <h1 className="mt-1 font-display text-2xl font-black leading-tight sm:text-3xl">
            Compra e venda de diversos produtos.
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Encontre o que precisa perto de si e fale diretamente com o vendedor.
          </p>
          <div className="mt-4 flex gap-2">
            <Link to="/pesquisa" className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">
              Ver produtos
            </Link>
            <Link to="/auth" className="rounded-xl border border-border px-4 py-2 text-sm font-semibold">
              Quero vender
            </Link>
          </div>
        </section>

        <Section title="Categorias">
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
            {(categories ?? []).map((c) => (
              <Link
                key={c.id}
                to="/pesquisa"
                search={{ cat: c.slug }}
                className="shrink-0 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium hover:border-primary"
              >
                {c.name}
              </Link>
            ))}
          </div>
        </Section>

        <Section title="Recém-chegados">
          {recent.isLoading ? (
            <EmptyState>A carregar…</EmptyState>
          ) : recent.data && recent.data.length > 0 ? (
            <ProductGrid products={recent.data} />
          ) : (
            <EmptyState>Ainda não há produtos publicados. Seja o primeiro a vender no Bazar do Bié!</EmptyState>
          )}
        </Section>

        <Section title="Mais vendidos">
          {best.data && best.data.length > 0 ? (
            <ProductGrid products={best.data} />
          ) : (
            <EmptyState>Ainda estamos a construir os produtos mais vendidos.</EmptyState>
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
