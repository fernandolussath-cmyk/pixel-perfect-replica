import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { MapPin, MessageCircle, Phone, Store } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { EmptyState, ProductGrid, Section } from "@/components/product-grid";
import { useSignedImageUrls } from "@/lib/images";
import { PRODUCT_SELECT, sellerName, type ProductListItem } from "@/lib/queries";
import { formatDate, formatKz, whatsappLink } from "@/lib/format";
import { addComment } from "@/lib/seller.functions";

export const Route = createFileRoute("/produto/$id")({
  head: () => ({
    meta: [
      { title: "Produto — Bazar do Bié" },
      { name: "description", content: "Veja os detalhes do produto e contacte o vendedor no Bazar do Bié." },
      { property: "og:title", content: "Produto — Bazar do Bié" },
      { property: "og:description", content: "Veja os detalhes do produto e contacte o vendedor." },
      { property: "og:type", content: "product" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ProductPage,
});

function ProductPage() {
  const { id } = Route.useParams();
  const { data: product, isLoading } = useQuery({
    queryKey: ["product", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("products")
        .select("*, product_images(url, position), sellers(id, full_name, store_name, municipality, phone), categories(name, slug)")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const images = [...(product?.product_images ?? [])].sort((a, b) => a.position - b.position).map((i) => i.url);
  const { data: urls } = useSignedImageUrls(images);
  const [active, setActive] = useState(0);

  const others = useQuery({
    queryKey: ["seller-others", product?.seller_id, id],
    enabled: !!product,
    queryFn: async () => {
      const { data } = await supabase
        .from("products")
        .select(PRODUCT_SELECT)
        .eq("seller_id", product!.seller_id)
        .eq("status", "aprovado")
        .neq("id", id)
        .limit(8);
      return (data ?? []) as unknown as ProductListItem[];
    },
  });

  if (isLoading) return <Shell><EmptyState>A carregar…</EmptyState></Shell>;
  if (!product) return <Shell><EmptyState>Produto não encontrado ou ainda não aprovado.</EmptyState></Shell>;

  const phone = product.contact_phone || product.sellers?.phone || "";
  const msg = `Olá! Vi o seu produto "${product.name}" (${formatKz(product.price)}) no Bazar do Bié. Ainda está disponível?`;
  const mainUrl = images[active] ? urls?.[images[active]] : null;

  return (
    <Shell>
      <div className="grid gap-5 md:grid-cols-2">
        <div className="space-y-2">
          <div className="aspect-square overflow-hidden rounded-2xl border border-border bg-muted">
            {mainUrl && <img src={mainUrl} alt={product.name} className="h-full w-full object-cover" />}
          </div>
          {images.length > 1 && (
            <div className="no-scrollbar flex gap-2 overflow-x-auto">
              {images.map((p, i) => (
                <button
                  key={p}
                  onClick={() => setActive(i)}
                  className={`h-16 w-16 shrink-0 overflow-hidden rounded-lg border ${i === active ? "border-primary" : "border-border"}`}
                >
                  {urls?.[p] && <img src={urls[p]} alt="" className="h-full w-full object-cover" />}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="space-y-4">
          {product.status !== "aprovado" && (
            <p className="rounded-xl bg-secondary px-3 py-2 text-sm">
              {product.status === "vendido" ? "Este produto já foi vendido." : `Estado: ${product.status}`}
            </p>
          )}
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              {product.categories?.name ?? "Sem categoria"} · {product.condition === "novo" ? "Novo" : "Usado"}
            </p>
            <h1 className="mt-1 font-display text-2xl font-black">{product.name}</h1>
            <p className="mt-2 font-display text-3xl font-black text-primary">{formatKz(product.price)}</p>
          </div>
          <p className="flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="h-4 w-4" /> {product.location} · Quantidade: {product.quantity}
          </p>
          <p className="whitespace-pre-line text-sm leading-relaxed">{product.description || "Sem descrição."}</p>
          {phone && product.status === "aprovado" && (
            <div className="grid grid-cols-2 gap-2">
              <a
                href={whatsappLink(phone, msg)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground"
              >
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </a>
              <a
                href={`tel:${phone}`}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-border py-3 text-sm font-semibold"
              >
                <Phone className="h-4 w-4" /> Ligar
              </a>
            </div>
          )}
          {product.sellers && (
            <Link
              to="/vendedor/$id"
              params={{ id: product.sellers.id }}
              className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3"
            >
              <Store className="h-5 w-5 text-primary" />
              <div>
                <p className="font-semibold">{sellerName(product.sellers)}</p>
                <p className="text-xs text-muted-foreground">{product.sellers.municipality} · Ver todos os produtos</p>
              </div>
            </Link>
          )}
          <p className="text-xs text-muted-foreground">
            Entregas em locais públicos/combinados entre comprador e vendedor. Publicado em {formatDate(product.created_at)}.
          </p>
        </div>
      </div>

      <Comments productId={id} />

      {others.data && others.data.length > 0 && (
        <Section title="Mais deste vendedor">
          <ProductGrid products={others.data} />
        </Section>
      )}
    </Shell>
  );
}

function Comments({ productId }: { productId: string }) {
  const qc = useQueryClient();
  const send = useServerFn(addComment);
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const { data } = useQuery({
    queryKey: ["comments", productId],
    queryFn: async () => {
      const { data } = await supabase
        .from("comments")
        .select("id, author_name, text, created_at")
        .eq("product_id", productId)
        .eq("status", "publicado")
        .order("created_at", { ascending: false });
      return data ?? [];
    },
  });
  return (
    <Section title="Comentários">
      <form
        className="space-y-2"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            await send({ data: { productId, authorName: name, text } });
            setText("");
            qc.invalidateQueries({ queryKey: ["comments", productId] });
            toast.success("Comentário publicado.");
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Não foi possível comentar.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="O seu nome" className="h-10 w-full rounded-xl border border-border bg-card px-3 text-sm" />
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Escreva um comentário" rows={2} className="w-full rounded-xl border border-border bg-card p-3 text-sm" />
        <button disabled={busy} className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50">
          Comentar
        </button>
      </form>
      <ul className="space-y-2">
        {data?.map((c) => (
          <li key={c.id} className="rounded-xl border border-border bg-card p-3 text-sm">
            <p className="font-semibold">{c.author_name} <span className="text-xs font-normal text-muted-foreground">· {formatDate(c.created_at)}</span></p>
            <p className="mt-1">{c.text}</p>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-6xl space-y-8 px-4 py-5">{children}</main>
      <SiteFooter />
    </div>
  );
}
