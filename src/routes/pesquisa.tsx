import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { seoHead } from "@/lib/seo";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { EmptyState, ProductGrid } from "@/components/product-grid";
import { PRODUCT_SELECT, useCategories, useMunicipalities, type ProductListItem } from "@/lib/queries";

const searchSchema = z.object({
  q: z.string().optional(),
  cat: z.string().optional(),
  mun: z.string().optional(),
  cond: z.enum(["novo", "usado"]).optional(),
});

export const Route = createFileRoute("/pesquisa")({
  validateSearch: (s) => searchSchema.parse(s),
  head: () => seoHead({ path: "/pesquisa", title: "Produtos à venda em Angola — Bazar do Bié", description: "Pesquisa produtos no Bazar do Bié por nome, categoria, município e vendedor. Anúncios em Angola, com disponibilidade e entrega conforme a localidade." }),

  component: SearchPage,
});

function SearchPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/pesquisa" });
  const { data: categories } = useCategories();
  const { data: municipalities } = useMunicipalities();

  const results = useQuery({
    queryKey: ["search", search, categories?.length],
    enabled: !search.cat || !!categories,
    queryFn: async () => {
      let q = supabase.from("products").select(PRODUCT_SELECT).eq("status", "aprovado");
      if (search.cat) {
        const c = categories?.find((x) => x.slug === search.cat);
        if (c) q = q.eq("category_id", c.id);
      }
      if (search.cond) q = q.eq("condition", search.cond);
      if (search.mun) q = q.ilike("location", `%${search.mun}%`);
      const { data, error } = await q.order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      let list = data as unknown as ProductListItem[];
      const term = search.q?.trim().toLowerCase();
      if (term) {
        list = list.filter((p) =>
          [p.name, p.categories?.name, p.location, p.sellers?.municipality, p.sellers?.full_name, p.sellers?.store_name]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(term)),
        );
      }
      return list;
    },
  });

  const set = (patch: Partial<z.infer<typeof searchSchema>>) =>
    navigate({ search: (prev) => ({ ...prev, ...patch }) });

  const selectCls = "h-10 rounded-xl border border-border bg-card px-3 text-sm";

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader initialQuery={search.q ?? ""} />
      <main className="mx-auto max-w-6xl space-y-4 px-4 py-5">
        <h1 className="font-display text-xl font-black">
          {search.q ? `Resultados para “${search.q}”` : "Todos os produtos"}
        </h1>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <select className={selectCls} value={search.cat ?? ""} onChange={(e) => set({ cat: e.target.value || undefined })}>
            <option value="">Todas as categorias</option>
            {categories?.map((c) => (
              <option key={c.id} value={c.slug}>{c.name}</option>
            ))}
          </select>
          <select className={selectCls} value={search.mun ?? ""} onChange={(e) => set({ mun: e.target.value || undefined })}>
            <option value="">Todos os municípios</option>
            {[...new Set((municipalities ?? []).map((m) => m.province))].map((province) => (
              <optgroup key={province} label={province}>
                {(municipalities ?? []).filter((m) => m.province === province).map((m) => <option key={m.id} value={m.name}>{m.name}</option>)}
              </optgroup>
            ))}
          </select>
          <select
            className={selectCls}
            value={search.cond ?? ""}
            onChange={(e) => set({ cond: (e.target.value || undefined) as "novo" | "usado" | undefined })}
          >
            <option value="">Novo e usado</option>
            <option value="novo">Novo</option>
            <option value="usado">Usado</option>
          </select>
          <button
            className="h-10 rounded-xl border border-border text-sm"
            onClick={() => navigate({ search: {} })}
          >
            Limpar filtros
          </button>
        </div>
        {results.isLoading ? (
          <EmptyState>A procurar…</EmptyState>
        ) : results.data && results.data.length > 0 ? (
          <ProductGrid products={results.data} />
        ) : (
          <EmptyState>Nenhum produto encontrado com estes filtros.</EmptyState>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
