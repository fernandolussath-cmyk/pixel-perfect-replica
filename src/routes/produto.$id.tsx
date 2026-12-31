import { createFileRoute, Link } from "@tanstack/react-router";
import { seoHead, SITE_URL, NOINDEX, getProductSeo } from "@/lib/seo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { useRecommendations } from "@/hooks/use-recommendations";
import { MessageCircle, Phone, Store, ShoppingCart, Truck, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { EmptyState, ProductGrid, Section } from "@/components/product-grid";
import { useSignedImageUrls } from "@/lib/images";
import { PRODUCT_SELECT, productDiscountPercent, type ProductListItem } from "@/lib/queries";
import { formatDate, formatKz, whatsappLink } from "@/lib/format";
import { addComment, getPublicProductDetail } from "@/lib/seller.functions";
import { recordAffiliateClick } from "@/lib/affiliate.functions";
import { ChatLauncher } from "@/components/chat";
import { useCart } from "@/lib/cart";
import { getAffiliateVisitorKey, saveAffiliateProductAttribution } from "@/lib/affiliate-attribution";

export const Route = createFileRoute("/produto/$id")({
  loader: ({ params }) => getProductSeo({ data: { id: params.id } }).catch(() => null),
  validateSearch: (search: Record<string, unknown>): { ref?: string } => {
    const ref = typeof search["ref"] === "string" ? search["ref"].trim().slice(0, 24) : "";
    return ref ? { ref } : {};
  },
  head: ({ params, loaderData }) => {
    const p = loaderData;
    if (!p) return { ...seoHead({ path: `/produto/${params.id}`, title: "Produto — Bazar do Bié", description: "Consulta produtos e vendedores no Bazar do Bié, em Angola." }), meta: [...seoHead({ path: `/produto/${params.id}`, title: "Produto — Bazar do Bié", description: "Consulta produtos e vendedores no Bazar do Bié, em Angola." }).meta, NOINDEX] };
    const desc = p.description || `${p.name} à venda${p.location ? " em " + p.location : ""}${p.seller ? ", por " + p.seller : ""}. Contacta o vendedor no Bazar do Bié.`;
    const base = seoHead({ path: `/produto/${params.id}`, title: `${p.name} — Bazar do Bié`, description: desc, type: "product" });
    const ld = {
      "@context": "https://schema.org", "@type": "Product", name: p.name, description: desc, url: `${SITE_URL}/produto/${params.id}`,
      ...(p.category ? { category: p.category } : {}),
      offers: { "@type": "Offer", price: p.price, priceCurrency: "AOA", url: `${SITE_URL}/produto/${params.id}`,
        availability: p.status === "aprovado" ? "https://schema.org/InStock" : "https://schema.org/SoldOut",
        itemCondition: p.condition === "novo" ? "https://schema.org/NewCondition" : "https://schema.org/UsedCondition",
        ...(p.seller ? { seller: { "@type": "Organization", name: p.seller } } : {}) },
    };
    return { ...base, scripts: [{ type: "application/ld+json", children: JSON.stringify(ld) }] };
  },

  component: ProductPage,
});

function ProductPage() {
  const { id } = Route.useParams();
  const { ref: affiliateRef } = Route.useSearch();
  const runGetProductDetail = useServerFn(getPublicProductDetail);
  const runRecordAffiliateClick = useServerFn(recordAffiliateClick);
  const { data: product, isLoading, error: productError } = useQuery({
    queryKey: ["product", id],
    queryFn: async () => runGetProductDetail({ data: { productId: id } }),
  });
  const { recordCategory } = useRecommendations();
  const recordedProduct = useRef("");
  useEffect(() => {
    if (!product || product.status !== "aprovado" || !product.categories?.slug || recordedProduct.current === id) return;
    recordedProduct.current = id;
    recordCategory(product.categories.slug);
  }, [id, product?.status, product?.categories?.slug, recordCategory]);
  useEffect(() => {
    if (!affiliateRef || !product?.affiliate_enabled) return;
    const visitorKey = getAffiliateVisitorKey();
    if (!visitorKey) return;
    void runRecordAffiliateClick({ data: { affiliateCode: affiliateRef, productId: id, visitorKey } })
      .then((result) => {
        if (result?.tracked) saveAffiliateProductAttribution(id, affiliateRef);
      })
      .catch(() => undefined);
  }, [affiliateRef, id, product?.affiliate_enabled, runRecordAffiliateClick]);
  const images = [...(product?.product_images ?? [])].sort((a, b) => a.position - b.position).map((i) => i.url);
  const variants = (product as any)?.variants ?? [];
  const variantImagePaths = variants.map((variant: any) => variant.image_url);
  const { data: urls } = useSignedImageUrls([...images, ...variantImagePaths]);
  const [active, setActive] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const selectedVariant = variants.find((variant: any) => variant.id === selectedVariantId) ?? null;
  const selectedPrice = Number(selectedVariant?.price ?? product?.price ?? 0);
  const selectedStock = Number(selectedVariant?.quantity ?? product?.quantity ?? 0);
  const selectedImagePath = selectedVariant?.image_url ?? images[active];
  const { addItem } = useCart();
  const [purchaseQuantity, setPurchaseQuantity] = useState(1);
  useEffect(() => {
    const availableVariants = (product as any)?.variants ?? [];
    if (availableVariants.length && !availableVariants.some((variant: any) => variant.id === selectedVariantId)) {
      const firstAvailable = availableVariants.find((variant: any) => Number(variant.quantity) > 0) ?? availableVariants[0];
      if (firstAvailable) setSelectedVariantId(firstAvailable.id);
    }
    const minimum = Math.max(1, Number(product?.min_order_quantity ?? 1));
    const stock = Number(availableVariants.length
      ? (availableVariants.find((variant: any) => variant.id === selectedVariantId)?.quantity ?? 0)
      : (product?.quantity ?? 0));
    if (stock > 0 && purchaseQuantity > stock) setPurchaseQuantity(stock);
    else if (stock >= minimum && purchaseQuantity < minimum) setPurchaseQuantity(minimum);
  }, [product?.quantity, product?.min_order_quantity, (product as any)?.variants, selectedVariantId, purchaseQuantity]);
  const discountPercentage = product ? productDiscountPercent(product.original_price, Number(product.price)) : 0;
  const minimumOrderQuantity = Math.max(1, Number(product?.min_order_quantity ?? 1));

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
  if (productError) return <Shell><EmptyState>Erro ao carregar o produto: {productError instanceof Error ? productError.message : "erro desconhecido"}</EmptyState></Shell>;
  if (!product) return <Shell><EmptyState>Produto não encontrado ou ainda não aprovado.</EmptyState></Shell>;

  const phone = product.contact_phone || product.sellers?.phone || "";
  const msg = `Olá! Vi o seu produto "${product.name}${selectedVariant ? ` — ${selectedVariant.label}` : ""}" (${formatKz(selectedPrice)}) no Bazar do Bié. Ainda está disponível?`;
  const mainUrl = selectedImagePath ? urls?.[selectedImagePath] : null;
  const paymentOptions = Array.isArray((product as any).payment_options)
    ? (product as any).payment_options as string[]
    : ["delivery", "advance"];
  const sellerPaymentMethods = (product.sellers?.payment_methods ?? []) as string[];
  const deliveryMethods = sellerPaymentMethods.filter((method) => ["keche", "iban", "express"].includes(method));
  const allowsDelivery = paymentOptions.includes("delivery") && deliveryMethods.length > 0;
  const allowsAdvance = paymentOptions.includes("advance") && sellerPaymentMethods.includes("reference");
  const hasCheckoutPaymentMethod = allowsDelivery || allowsAdvance;
  const reservedMessage = `Olá! Vi que o produto "${product.name}" está reservado no Bazar do Bié. Gostaria de confirmar a disponibilidade e os detalhes da entrega.`;

  return (
    <Shell>
      <div className="grid w-full min-w-0 grid-cols-1 gap-5 md:grid-cols-2">
        <div className="min-w-0 space-y-2">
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
              {product.status === "vendido" ? "Este produto já foi vendido." : product.status === "reservado" ? "Não há unidades disponíveis neste momento; as unidades restantes estão reservadas." : `Estado: ${product.status}`}
            </p>
          )}
          {product.status === "aprovado" && (
            <p className="flex items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-sm">
              <span className="font-bold">Disponível agora:</span> {selectedStock} unidade(s)
            </p>
          )}
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              {product.categories?.name ?? "Sem categoria"} · {product.condition === "novo" ? "Novo" : "Usado"}
            </p>
            <h1 className="mt-1 font-display text-2xl font-black">{product.name}</h1>
            {variants.length > 0 && (
              <section className="mt-4 space-y-2 rounded-xl border border-border p-3">
                <h2 className="text-sm font-bold">Escolhe uma opção</h2>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {variants.map((variant: any) => {
                    const imageUrl = urls?.[variant.image_url];
                    const available = Number(variant.quantity) > 0;
                    const activeOption = selectedVariantId === variant.id;
                    return (
                      <button key={variant.id} type="button" disabled={!available}
                        onClick={() => { setSelectedVariantId(variant.id); setPurchaseQuantity(Math.min(Math.max(minimumOrderQuantity, 1), Number(variant.quantity))); }}
                        aria-pressed={activeOption}
                        className={`overflow-hidden rounded-xl border text-left transition ${activeOption ? "border-primary ring-2 ring-primary/20" : "border-border"} disabled:cursor-not-allowed disabled:opacity-50`}>
                        <div className="aspect-square bg-secondary">{imageUrl && <img src={imageUrl} alt={variant.label} className="h-full w-full object-cover" />}</div>
                        <div className="space-y-1 p-2">
                          <p className="line-clamp-2 text-xs font-bold">{variant.label}</p>
                          <p className="text-sm font-black text-primary">{formatKz(Number(variant.price))}</p>
                          <p className="text-[10px] text-muted-foreground">{available ? `${variant.quantity} disponível(is)` : "Esgotado"}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
            <div className="mt-2 space-y-1">
              {discountPercentage>0&&<div className="flex items-center gap-2"><span className="text-sm text-muted-foreground line-through">{formatKz(product.original_price!)}</span><span className="rounded-full bg-rose-500/10 px-2 py-1 text-xs font-bold text-rose-700 dark:text-rose-300">{discountPercentage}% de desconto</span></div>}
              <p className="font-display text-3xl font-black text-primary">{formatKz(selectedPrice)} <span className="text-sm font-medium text-muted-foreground">por unidade</span></p>
              <p className="flex items-center gap-2 rounded-xl border border-sky-500/25 bg-sky-500/5 p-3 text-sm font-semibold text-sky-800 dark:text-sky-200"><Truck className="h-4 w-4 shrink-0"/>Entrega coordenada pelo Bazar do Bié Express</p>
              <div className="rounded-xl border border-primary/25 bg-primary/5 p-3">
                <p className="text-sm font-bold">Modalidades de pagamento deste produto</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {allowsDelivery && deliveryMethods.map((method) => <span key={method} className="rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold">{method === "keche" ? "CASH na entrega" : method === "iban" ? "Transferência na entrega" : "Multicaixa Express na entrega"}</span>)}
                  {allowsAdvance && <span className="rounded-full border border-primary/30 bg-primary/5 px-3 py-1 text-xs font-semibold">Pagamento antecipado por referência</span>}
                </div>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  {allowsDelivery && allowsAdvance
                    ? "Escolhe no checkout entre pagar na entrega pelos métodos indicados ou antecipadamente por referência do Bazar do Bié."
                    : allowsAdvance
                      ? "Este produto é pago antecipadamente por referência do Bazar do Bié. Os dados e o envio do comprovativo aparecem no checkout."
                      : allowsDelivery
                        ? "Este produto é pago no acto da entrega, através dos métodos indicados."
                        : "O vendedor ainda não activou um método compatível com a modalidade de pagamento deste produto. A compra ficará disponível quando actualizar as definições de pagamento."}
                </p>
              </div>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">Disponíveis: {product.quantity} unidade(s){Number(product.sold_count)>0? ` · ${product.sold_count} vendidos` : ""}</p>
          <p className="whitespace-pre-line text-sm leading-relaxed">{product.description || "Sem descrição."}</p>
          {product.status === "reservado" && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
              <p className="font-bold">Compra confirmada — entrega em 24 horas</p>
              <p className="mt-1">O produto está reservado para ti e indisponível para outros compradores. O vendedor prepara o produto e regista a passagem ao Bazar do Bié Express, que acompanha a entrega final.</p>
            </div>
          )}
          {product.status === "aprovado" && (
            <div className="space-y-2">
              <button type="button" disabled={!hasCheckoutPaymentMethod || (variants.length > 0 && !selectedVariant) || selectedStock < minimumOrderQuantity} onClick={() => { if (affiliateRef && product.affiliate_enabled) saveAffiliateProductAttribution(id, affiliateRef); addItem(id, purchaseQuantity, selectedVariant?.id); toast.success(`${product.name}${selectedVariant ? ` — ${selectedVariant.label}` : ""} adicionado ao carrinho.`); }} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-primary bg-primary/5 px-4 py-3 text-sm font-bold text-primary transition hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-50">
                <ShoppingCart className="h-4 w-4" /> Adicionar ao carrinho
              </button>
              {hasCheckoutPaymentMethod ? (
                <Link to="/carrinho" onClick={() => { if (affiliateRef && product.affiliate_enabled) saveAffiliateProductAttribution(id, affiliateRef); addItem(id, purchaseQuantity, selectedVariant?.id); }} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground">
                  Comprar agora <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <button type="button" disabled className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-muted px-4 py-3 text-sm font-bold text-muted-foreground">
                  Pagamento ainda não configurado
                </button>
              )}
              <p className="text-center text-xs leading-5 text-muted-foreground">No checkout, a plataforma apresenta apenas os métodos de pagamento permitidos para este produto.</p>
            </div>
          )}
          {phone && ["aprovado", "reservado"].includes(product.status) && (
            <div className="grid grid-cols-2 gap-2">
              <ChatLauncher contextType="produto" contextId={id} recipientId={product.seller_id} recipientName={product.sellers?.store_name || product.sellers?.full_name || "Vendedor"} className="col-span-2 w-full" />
              <a
                href={whatsappLink(phone, product.status === "reservado" ? reservedMessage : msg)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-bold text-primary-foreground"
              >
                <MessageCircle className="h-4 w-4" /> {product.status === "reservado" ? "Contactar vendedor" : "WhatsApp"}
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
                <p className="font-semibold">{product.sellers.full_name || "Vendedor"}</p>
                {product.sellers.store_name && <p className="text-sm text-primary">{product.sellers.store_name}</p>}
                <p className="text-xs text-muted-foreground">Ver todos os produtos</p>
              </div>
            </Link>
          )}
          <p className="text-xs text-muted-foreground">
            A entrega é coordenada pelo Bazar do Bié Express. A modalidade de pagamento é seleccionada no checkout. Publicado em {formatDate(product.created_at)}.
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
      <main className="mx-auto w-full min-w-0 max-w-6xl space-y-8 overflow-x-clip px-3 py-5 sm:px-4">{children}</main>
      <SiteFooter />
    </div>
  );
}
