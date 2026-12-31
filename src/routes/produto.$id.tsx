import { buyerContactSchema } from "@/lib/buyer-contact";
import { createFileRoute, Link } from "@tanstack/react-router";
import { seoHead, SITE_URL, NOINDEX, getProductSeo } from "@/lib/seo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRecommendations } from "@/hooks/use-recommendations";
import { CheckCircle2, MessageCircle, Phone, Store, ShoppingCart, Truck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/site-header";
import { useMunicipalities } from "@/lib/queries";
import { ProvinceMunicipalitySelect } from "@/components/ProvinceMunicipalitySelect";
import { SiteFooter } from "@/components/site-footer";
import { EmptyState, ProductGrid, Section } from "@/components/product-grid";
import { useSignedImageUrls } from "@/lib/images";
import { PRODUCT_SELECT, isProductDeliveryCovered, productDiscountPercent, type ProductListItem } from "@/lib/queries";
import { formatDate, formatKz, whatsappLink } from "@/lib/format";
import { addComment, getPublicProductDetail, reserveProduct } from "@/lib/seller.functions";
import { recordAffiliateClick } from "@/lib/affiliate.functions";
import { ChatLauncher } from "@/components/chat";
import { useCart } from "@/lib/cart";
import { getAffiliateVisitorKey, getProductAffiliateCode, saveAffiliateProductAttribution } from "@/lib/affiliate-attribution";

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
  const [buyerName, setBuyerName] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [buyerAlternatePhone, setBuyerAlternatePhone] = useState("");
  const [buyerWhatsAppConsent, setBuyerWhatsAppConsent] = useState(false);
  const [buyerAddress, setBuyerAddress] = useState("");
  const [buyerProvince, setBuyerProvince] = useState("Bié");
  const [buyerMunicipality, setBuyerMunicipality] = useState("Kuito");
  const { data: municipalities } = useMunicipalities();
  const [publicLandmarks, setPublicLandmarks] = useState("");
  const [purchaseQuantity, setPurchaseQuantity] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState<"keche"|"iban"|"express">("keche");
  useEffect(() => {
    const methods = (product?.sellers?.payment_methods ?? []) as string[];
    if (methods.length && !methods.includes(paymentMethod)) {
      setPaymentMethod(methods[0] as "keche"|"iban"|"express");
    }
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
  }, [product?.sellers?.payment_methods, product?.quantity, product?.min_order_quantity, (product as any)?.variants, selectedVariantId, paymentMethod, purchaseQuantity]);
  const deliveryCovered = product ? isProductDeliveryCovered(product, buyerMunicipality, buyerProvince) : false;
  const destinationDeliveryFee = deliveryCovered ? Number(product?.delivery_fee ?? 0) : 0;
  const discountPercentage = product ? productDiscountPercent(product.original_price, Number(product.price)) : 0;
  const minimumOrderQuantity = Math.max(1, Number(product?.min_order_quantity ?? 1));
  const [acceptPurchase, setAcceptPurchase] = useState(false);
  const [reserving, setReserving] = useState(false);
  const [reservationExpiresAt, setReservationExpiresAt] = useState<string | null>(null);
  const [trackingCode, setTrackingCode] = useState<string | null>(null);
  const [purchaseSuccess, setPurchaseSuccess] = useState(false);
  const runReserve = useServerFn(reserveProduct);
  const qc = useQueryClient();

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

  if (purchaseSuccess) {
    return (
      <main
        lang="pt-AO"
        role="status"
        aria-live="polite"
        className="fixed inset-0 z-[1000] flex min-h-[100svh] w-full items-center justify-center overflow-y-auto bg-background px-5 py-8"
      >
        <section className="mx-auto flex w-full max-w-xl flex-col items-center rounded-3xl border border-emerald-500/20 bg-card px-6 py-10 text-center shadow-2xl sm:px-10 sm:py-12">
          <CheckCircle2 aria-hidden="true" className="mb-6 h-24 w-24 text-emerald-500 sm:h-32 sm:w-32" strokeWidth={2.5} />
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-600">Compra registada com sucesso</p>
          <h1 className="mt-3 font-display text-2xl font-black leading-tight sm:text-3xl">
            OBRIGADO POR COMPRAR NO BAZAR DO BIÉ!
          </h1>
          <p className="mt-5 text-base leading-relaxed text-muted-foreground sm:text-lg">
            O Bazar do Bié Express acompanhará a entrega depois de o vendedor confirmar a disponibilidade e preparar o produto. Mantém o teu WhatsApp disponível.
          </p>
          {trackingCode ? (
            <div className="mt-6 w-full rounded-2xl border border-primary/25 bg-primary/5 p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Código de acompanhamento</p>
              <p className="mt-2 break-all font-mono text-xl font-black tracking-widest">{trackingCode}</p>
              <p className="mt-2 text-sm text-muted-foreground">Guarda este código. Para consultar a encomenda, usa também o mesmo telefone indicado na compra.</p>
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <button type="button" onClick={() => void navigator.clipboard.writeText(trackingCode).then(() => toast.success("Código copiado.")).catch(() => toast.error("Não foi possível copiar o código."))} className="min-h-11 flex-1 rounded-xl border border-border px-4 py-2 text-sm font-bold">Copiar código</button>
                <Link to="/acompanhar-encomenda" className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">Acompanhar encomenda</Link>
              </div>
            </div>
          ) : (
            <p className="mt-6 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-800">A compra foi registada. O código de acompanhamento ainda não está disponível; guarda o telefone usado na compra e contacta o vendedor.</p>
          )}
        </section>
      </main>
    );
  }

  if (isLoading) return <Shell><EmptyState>A carregar…</EmptyState></Shell>;
  if (productError) return <Shell><EmptyState>Erro ao carregar o produto: {productError instanceof Error ? productError.message : "erro desconhecido"}</EmptyState></Shell>;
  if (!product) return <Shell><EmptyState>Produto não encontrado ou ainda não aprovado.</EmptyState></Shell>;

  const phone = product.contact_phone || product.sellers?.phone || "";
  const msg = `Olá! Vi o seu produto "${product.name}${selectedVariant ? ` — ${selectedVariant.label}` : ""}" (${formatKz(selectedPrice)}) no Bazar do Bié. Ainda está disponível?`;
  const mainUrl = selectedImagePath ? urls?.[selectedImagePath] : null;
  const paymentMethodLabel = paymentMethod === "keche" ? "CASH" : paymentMethod === "iban" ? "Transferência bancária" : "Multicaixa Express";
  const buyerFullAddress = [buyerAddress.trim(), buyerMunicipality, buyerProvince].filter(Boolean).join(", ");
  const orderTotal = selectedPrice * purchaseQuantity + destinationDeliveryFee;
  const reservedMessage = [
    "Olá! Recebeste um novo pedido de compra através do Bazar do Bié.",
    "",
    `Produto: ${product.name}${selectedVariant ? ` — ${selectedVariant.label}` : ""}`,
    `Quantidade pretendida: ${purchaseQuantity} unidade(s)`,
    `Preço unitário do produto: ${formatKz(selectedPrice)}`,
    `Entrega: ${deliveryCovered ? (destinationDeliveryFee > 0 ? "incluída no total da encomenda" : "gratuita na área definida") : "a negociar com o vendedor"}`,
    `Taxa de entrega: ${deliveryCovered ? (destinationDeliveryFee > 0 ? `${formatKz(destinationDeliveryFee)} (cobrada uma única vez por encomenda)` : "0 Kz") : "a definir directamente com o vendedor"}`,
    `Total estimado: ${formatKz(orderTotal)}`,
    "",
    "DADOS DO COMPRADOR",
    `Nome: ${buyerName}`,
    `Telefone: ${buyerPhone}`,
    `Morada/localização: ${buyerFullAddress}`,
    `Pontos de referência: ${publicLandmarks}`,
    `Forma de pagamento escolhida: ${paymentMethodLabel}`,
    "",
    "Por favor, contacta o comprador para confirmar os detalhes e combinar a entrega."
  ].join("\n");

  async function onReserve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (purchaseQuantity < minimumOrderQuantity) {
      toast.error(`A quantidade mínima para este produto é ${minimumOrderQuantity} unidade(s).`);
      return;
    }
    if (!acceptPurchase) {
      toast.error("Confirma que pretendes comprar antes de reservar.");
      return;
    }
    const contacts = buyerContactSchema.safeParse({ buyerPhone, buyerAlternatePhone });
    if (!contacts.success) {
      toast.error(contacts.error.issues[0]?.message || "Indica telefones válidos.");
      return;
    }
    setReserving(true);
    try {
      const affiliateCode = product?.affiliate_enabled ? (affiliateRef || getProductAffiliateCode(id)) : null;
      if (affiliateRef && product?.affiliate_enabled) saveAffiliateProductAttribution(id, affiliateRef);
      if (variants.length && !selectedVariant) throw new Error("Selecciona uma opção antes de continuar.");
      if (purchaseQuantity > selectedStock) throw new Error("A quantidade excede o stock desta opção.");
      const result = await runReserve({ data: { productId: id, variantId: selectedVariant?.id ?? null, buyerName, ...contacts.data, buyerWhatsAppConsent, buyerAddress: buyerFullAddress, buyerMunicipality, buyerProvince, publicLandmarks, paymentMethod, quantity: purchaseQuantity, affiliateCode } });
      setReservationExpiresAt(result.expiresAt);
      setTrackingCode(result.trackingCode || null);
      setPurchaseSuccess(true);
      await qc.invalidateQueries({ queryKey: ["product", id] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível reservar o produto.");
    } finally {
      setReserving(false);
    }
  }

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
              {deliveryCovered ? (
                <p className="rounded-xl bg-emerald-500/10 p-3 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                  {destinationDeliveryFee > 0 ? `Taxa de entrega: ${formatKz(destinationDeliveryFee)} por encomenda, cobrada uma única vez.` : "Entrega gratuita na área definida pelo vendedor."}
                </p>
              ) : (
                <p className="rounded-xl bg-amber-500/10 p-3 text-sm font-semibold text-amber-800 dark:text-amber-200">Entrega a negociar com o vendedor para este município; a taxa ainda não está incluída.</p>
              )}
              <div className="rounded-xl border border-primary/25 bg-primary/5 p-3"><p className="text-sm font-bold">Modalidades de pagamento aceites</p><div className="mt-2 flex flex-wrap gap-2">{((product as any).payment_options ?? ["delivery","advance"]).includes("delivery")&&<span className="rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold">Pagamento no acto da entrega</span>}{((product as any).payment_options ?? ["delivery","advance"]).includes("advance")&&<span className="rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold">Pagamento antecipado</span>}</div><p className="mt-2 text-xs text-muted-foreground">{((product as any).payment_options ?? ["delivery","advance"]).includes("advance")?"Para pagamento antecipado, utilize o carrinho e seleccione pagamento por referência.":"O pagamento será efectuado no acto da entrega."}</p></div>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">Disponíveis: {product.quantity} unidade(s){Number(product.sold_count)>0? ` · ${product.sold_count} vendidos` : ""}</p>
          <p className="whitespace-pre-line text-sm leading-relaxed">{product.description || "Sem descrição."}</p>
          {product.status === "reservado" && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
              <p className="font-bold">Compra confirmada — entrega em 24 horas</p>
              <p className="mt-1">O produto está reservado para ti e indisponível para outros compradores. O vendedor prepara o produto e regista a passagem ao Bazar do Bié Express, que acompanha a entrega final.{reservationExpiresAt ? ` Prazo de confirmação: ${new Date(reservationExpiresAt).toLocaleString("pt-PT")}.` : ""}</p>
            </div>
          )}
          {product.status === "aprovado" && (
            <button type="button" disabled={(variants.length > 0 && !selectedVariant) || selectedStock < minimumOrderQuantity} onClick={() => { if (affiliateRef && product.affiliate_enabled) saveAffiliateProductAttribution(id, affiliateRef); addItem(id, purchaseQuantity, selectedVariant?.id); toast.success(`${product.name}${selectedVariant ? ` — ${selectedVariant.label}` : ""} adicionado ao carrinho.`); }} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-primary bg-primary/5 px-4 py-3 text-sm font-bold text-primary transition hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-50">
              <ShoppingCart className="h-4 w-4" /> Adicionar ao carrinho
            </button>
          )}
          {product.status === "aprovado" && (
            <form onSubmit={onReserve} className="space-y-3 rounded-2xl border border-primary/30 bg-card p-4">
              <div><h2 className="font-display text-lg font-black">Queres comprar este produto?</h2><p className="mt-1 text-sm text-muted-foreground">O vendedor confirma a disponibilidade e prepara o produto. A passagem e a entrega ao comprador são acompanhadas pelo Bazar do Bié Express. O pagamento é feito no acto da entrega, de acordo com o método indicado.</p></div>
              <div className="rounded-xl border border-border bg-secondary/40 p-3"><p className="text-sm font-bold">Métodos de pagamento aceites pelo vendedor</p>{(product.sellers?.payment_methods??[]).length ? <div className="mt-2 flex flex-wrap gap-2">{(product.sellers?.payment_methods??[]).map((method:string)=><span key={method} className="rounded-full border border-primary/25 bg-primary/5 px-3 py-1 text-xs font-semibold">{method==="keche"?"CASH":method==="iban"?"Transferência bancária":method==="express"?"Multicaixa Express":method}</span>)}</div> : <p className="mt-1 text-sm text-muted-foreground">O vendedor ainda não indicou os métodos de pagamento aceites.</p>}</div>
              <label className="block space-y-1 text-sm font-semibold">Quantidade pretendida<input required type="number" min={minimumOrderQuantity} max={selectedStock} step="1" value={purchaseQuantity} onChange={e=>setPurchaseQuantity(Math.max(minimumOrderQuantity, Math.min(selectedStock, Number(e.target.value)||minimumOrderQuantity)))} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" /><span className="block text-xs font-normal text-muted-foreground">Mínimo: {minimumOrderQuantity} · Disponíveis: {selectedStock} unidade(s).</span></label>
              <div className="rounded-xl border border-border bg-secondary/40 p-3 text-sm">
                <p className="font-bold">Resumo da encomenda</p>
                <div className="mt-2 flex justify-between gap-3"><span>Produtos ({purchaseQuantity} × {formatKz(selectedPrice)})</span><span>{formatKz(selectedPrice * purchaseQuantity)}</span></div>
                <div className="mt-1 flex justify-between gap-3"><span>Entrega</span><span>{deliveryCovered ? (destinationDeliveryFee > 0 ? `${formatKz(destinationDeliveryFee)} (uma vez)` : "Grátis") : "A negociar com o vendedor"}</span></div>
                <div className="mt-2 flex justify-between gap-3 border-t border-border pt-2 font-bold"><span>Total estimado{!deliveryCovered ? " (sem entrega)" : ""}</span><span>{formatKz(orderTotal)}</span></div>
              </div>
              <label className="block space-y-1 text-sm font-semibold">Nome completo<input required minLength={2} maxLength={120} value={buyerName} onChange={e=>setBuyerName(e.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" placeholder="O teu nome" /></label>
              <label className="block space-y-1 text-sm font-semibold">WhatsApp / telefone principal<input type="tel" autoComplete="tel" required minLength={6} maxLength={40} value={buyerPhone} onChange={e=>setBuyerPhone(e.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" placeholder="+244 923 000 000" /></label>
              <label className="block space-y-1 text-sm font-semibold">Telefone alternativo (opcional)<input type="tel" maxLength={40} value={buyerAlternatePhone} onChange={(event) => setBuyerAlternatePhone(event.target.value)} placeholder="+244 923 000 000" className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" /><span className="block text-xs font-normal text-muted-foreground">Pode ser o mesmo número ou outro número onde possamos contactar-te.</span></label>
              <label className="flex items-start gap-3 rounded-xl border border-border p-3 text-sm font-medium">
                <input type="checkbox" checked={buyerWhatsAppConsent} onChange={event => setBuyerWhatsAppConsent(event.target.checked)} className="mt-0.5 h-4 w-4 accent-primary" />
                <span>Quero receber pelo WhatsApp a confirmação desta encomenda do Bazar do Bié.</span>
              </label>
              <label className="block space-y-1 text-sm font-semibold">Morada de entrega<input required minLength={3} maxLength={150} value={buyerAddress} onChange={e=>setBuyerAddress(e.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" placeholder="Bairro, rua e número da casa" /></label><div className="sm:col-span-2"><ProvinceMunicipalitySelect municipalities={municipalities??[]} value={buyerMunicipality} onChange={setBuyerMunicipality} onProvinceChange={setBuyerProvince} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" provinceLabel="Província de entrega" municipalityLabel="Município de entrega"/></div>
              <label className="block space-y-1 text-sm font-semibold">Pontos de referência públicos<textarea required minLength={3} maxLength={240} value={publicLandmarks} onChange={e=>setPublicLandmarks(e.target.value)} className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm" placeholder="Ex.: perto do hospital, mercado ou jardim municipal" /></label>
              <label className="block space-y-1 text-sm font-semibold">Forma de pagamento<select required value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value as "keche"|"iban"|"express")} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm">{(product.sellers?.payment_methods??[]).map((method:string)=><option key={method} value={method}>{method==="keche"?"CASH":method==="iban"?"Transferência bancária":method==="express"?"Multicaixa Express":method}</option>)}</select></label>
              <label className="flex items-start gap-2 text-sm"><input required type="checkbox" checked={acceptPurchase} onChange={e=>setAcceptPurchase(e.target.checked)} className="mt-1" /><span>Confirmo que quero comprar este produto, aceito combinar o pagamento diretamente com o vendedor usando um dos métodos indicados e compreendo que a entrega deve ocorrer em até 24 horas. Não farei pagamentos através da plataforma.</span></label>
              <button disabled={reserving || !(product.sellers?.payment_methods??[]).length || selectedStock < minimumOrderQuantity || (variants.length > 0 && !selectedVariant)} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">{reserving ? "A confirmar compra…" : `Comprar ${purchaseQuantity} unidade(s)`}</button>
            </form>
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
            A entrega será combinada diretamente entre o comprador e o vendedor. Publicado em {formatDate(product.created_at)}.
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
