import { createFileRoute, Link } from "@tanstack/react-router";
import { seoHead, SITE_URL, SITE_NAME, NOINDEX, getProductSeo, getSellerSeo } from "@/lib/seo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent } from "react";
import { MapPin, MessageCircle, Phone, Store } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { EmptyState, ProductGrid, Section } from "@/components/product-grid";
import { useSignedImageUrls } from "@/lib/images";
import { PRODUCT_SELECT, type ProductListItem } from "@/lib/queries";
import { formatDate, formatKz, whatsappLink } from "@/lib/format";
import { addComment, getPublicProductDetail, reserveProduct } from "@/lib/seller.functions";
import { createStripeCheckout } from "@/lib/stripe.functions";
import { ChatLauncher } from "@/components/chat";

export const Route = createFileRoute("/produto/$id")({
  loader: ({ params }) => getProductSeo({ data: { id: params.id } }).catch(() => null),
  head: ({ params, loaderData }) => {
    const p = loaderData;
    if (!p) return { meta: [{ title: "Produto — Bazar do Bié" }, NOINDEX] };
    const desc = p.description || `${p.name} à venda${p.location ? " em " + p.location : " no Bié"}${p.seller ? ", por " + p.seller : ""}. Contacta o vendedor no Bazar do Bié.`;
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

function googleMapsSearchUrl(location: string) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
}

function googleMapsDirectionsUrl(origin: string, destination: string) {
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}`;
}

function GoogleMapsLocationPreview({ sellerLocation, buyerLocation }: { sellerLocation: string; buyerLocation: string }) {
  const apiKey = import.meta.env["VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY"] as string | undefined;
  const hasBuyer = buyerLocation.trim().length >= 3;
  const location = sellerLocation.trim();
  if (!location) return null;

  const embedUrl = apiKey
    ? hasBuyer
      ? `https://www.google.com/maps/embed/v1/directions?key=${encodeURIComponent(apiKey)}&origin=${encodeURIComponent(buyerLocation.trim())}&destination=${encodeURIComponent(location)}&language=pt&region=AO`
      : `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(apiKey)}&q=${encodeURIComponent(location)}&language=pt&region=AO`
    : "";

  return (
    <div className="mt-3 overflow-hidden rounded-xl border border-border bg-background">
      {embedUrl ? (
        <iframe
          title={hasBuyer ? "Rota entre comprador e vendedor no Google Maps" : "Localização do vendedor no Google Maps"}
          src={embedUrl}
          className="h-64 w-full border-0 sm:h-72"
          loading="lazy"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      ) : (
        <div className="p-4 text-sm text-muted-foreground">Google Maps ainda não está configurado para este projeto.</div>
      )}
      <div className="flex flex-wrap gap-2 border-t border-border p-3">
        <a href={googleMapsSearchUrl(location)} target="_blank" rel="noreferrer" className="rounded-lg border border-border px-3 py-2 text-xs font-semibold">Abrir vendedor no Google Maps</a>
        {hasBuyer && <a href={googleMapsDirectionsUrl(buyerLocation.trim(), location)} target="_blank" rel="noreferrer" className="rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground">Ver rota comprador → vendedor</a>}
      </div>
    </div>
  );
}

function ProductPage() {
  const { id } = Route.useParams();
  const runGetProductDetail = useServerFn(getPublicProductDetail);
  const { data: product, isLoading, error: productError } = useQuery({
    queryKey: ["product", id],
    queryFn: async () => runGetProductDetail({ data: { productId: id } }),
  });
  const images = [...(product?.product_images ?? [])].sort((a, b) => a.position - b.position).map((i) => i.url);
  const { data: urls } = useSignedImageUrls(images);
  const [active, setActive] = useState(0);
  const [buyerName, setBuyerName] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [buyerAddress, setBuyerAddress] = useState("");
  const [publicLandmarks, setPublicLandmarks] = useState("");
  const [purchaseQuantity, setPurchaseQuantity] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState<"keche"|"iban"|"express">("keche");
  useEffect(() => {
    const methods = (product?.sellers?.payment_methods ?? []) as string[];
    if (methods.length && !methods.includes(paymentMethod)) {
      setPaymentMethod(methods[0] as "keche"|"iban"|"express");
    }
    if (product?.quantity && purchaseQuantity > product.quantity) {
      setPurchaseQuantity(product.quantity);
    }
    if (product?.quantity === 0) {
      setPurchaseQuantity(1);
    }
  }, [product?.sellers?.payment_methods, product?.quantity, paymentMethod, purchaseQuantity]);
  const [acceptPurchase, setAcceptPurchase] = useState(false);
  const [reserving, setReserving] = useState(false);
  const [reservationExpiresAt, setReservationExpiresAt] = useState<string | null>(null);
  const [payingOnline, setPayingOnline] = useState(false);
  const runReserve = useServerFn(reserveProduct);
  const runStripeCheckout = useServerFn(createStripeCheckout);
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

  if (isLoading) return <Shell><EmptyState>A carregar…</EmptyState></Shell>;
  if (productError) return <Shell><EmptyState>Erro ao carregar o produto: {productError instanceof Error ? productError.message : "erro desconhecido"}</EmptyState></Shell>;
  if (!product) return <Shell><EmptyState>Produto não encontrado ou ainda não aprovado.</EmptyState></Shell>;

  const phone = product.contact_phone || product.sellers?.phone || "";
  const msg = `Olá! Vi o seu produto "${product.name}" (${formatKz(product.price)}) no Bazar do Bié. Ainda está disponível?`;
  const mainUrl = images[active] ? urls?.[images[active]] : null;
  const sellerPaymentMethods = product.sellers?.payment_methods ?? [];
  const paymentMethodLabel = paymentMethod === "keche" ? "Keche" : paymentMethod === "iban" ? "Transferência bancária" : "Multicaixa Express";
  const sellerLocation = product.delivery_location || product.location || product.sellers?.municipality || "";
  const sellerMapsUrl = sellerLocation ? googleMapsSearchUrl(sellerLocation) : "";
  const buyerMapsUrl = buyerAddress.trim() ? googleMapsSearchUrl(buyerAddress.trim()) : "";
  const directionsUrl = sellerLocation && buyerAddress.trim() ? googleMapsDirectionsUrl(buyerAddress.trim(), sellerLocation) : "";
  const reservedMessage = [
    "Olá! Recebeste um novo pedido de compra através do Bazar do Bié.",
    "",
    `Produto: ${product.name}`,
    `Quantidade pretendida: ${purchaseQuantity} unidade(s)`,
    `Preço unitário: ${formatKz(product.price)}`,
    `Total estimado: ${formatKz(product.price * purchaseQuantity)}`,
    "",
    "DADOS DO COMPRADOR",
    `Nome: ${buyerName}`,
    `Telefone: ${buyerPhone}`,
    `Morada/localização: ${buyerAddress}`,
    `Pontos de referência: ${publicLandmarks}`,
    `Forma de pagamento escolhida: ${paymentMethodLabel}`,
    "",
    `Local de entrega indicado no anúncio: ${product.delivery_location || product.location}`,
    "Por favor, contacta o comprador para confirmar os detalhes e combinar a entrega."
  ].join("\n");

  async function onReserve(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!acceptPurchase) {
      toast.error("Confirma que pretendes comprar antes de reservar.");
      return;
    }
    setReserving(true);
    try {
      const result = await runReserve({ data: { productId: id, buyerName, buyerPhone, buyerAddress, publicLandmarks, paymentMethod, quantity: purchaseQuantity } });
      setReservationExpiresAt(result.expiresAt);
      await qc.invalidateQueries({ queryKey: ["product", id] });
      toast.success(
        result.whatsappSent
          ? `Pedido enviado e notificação automática enviada ao WhatsApp do vendedor: ${purchaseQuantity} unidade(s).`
          : `Pedido enviado ao vendedor para confirmação: ${purchaseQuantity} unidade(s). O stock e a comissão só serão atualizados quando o vendedor confirmar a venda.`,
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível reservar o produto.");
    } finally {
      setReserving(false);
    }
  }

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
              {product.status === "vendido" ? "Este produto já foi vendido." : product.status === "reservado" ? "Não há unidades disponíveis neste momento; as unidades restantes estão reservadas." : `Estado: ${product.status}`}
            </p>
          )}
          {product.status === "aprovado" && (
            <p className="flex items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-sm">
              <span className="font-bold">Disponível agora:</span> {product.quantity} unidade(s)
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
          <div className="rounded-2xl border border-primary/25 bg-primary/5 p-4">
            <p className="font-bold">Métodos de pagamento aceites</p>
            <p className="mt-1 text-sm leading-6">O pagamento é combinado diretamente com o vendedor, fora da plataforma. Não são publicados IBAN, números de conta ou outros dados financeiros.</p>{sellerPaymentMethods.length>0?<div className="mt-3 flex flex-wrap gap-2">{sellerPaymentMethods.map((method:string)=><span key={method} className="rounded-lg bg-background px-3 py-2 text-sm font-semibold">{method==="keche"?"Keche":method==="iban"?"Transferência bancária":method==="express"?"Multicaixa Express":method}</span>)}</div>:<p className="mt-2 text-sm text-amber-700">O vendedor ainda não selecionou os métodos de pagamento. Contacta-o para combinar.</p>}
          </div>
          <div className="rounded-2xl border border-border bg-card p-4">
            <p className="flex items-center gap-2 font-bold"><MapPin className="h-4 w-4 text-primary" /> Localização do vendedor</p>
            <p className="mt-2 text-sm leading-6">{sellerLocation || "Combina um local público de entrega diretamente com o vendedor."}</p>
            {sellerMapsUrl && <a href={sellerMapsUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center rounded-xl border border-border px-3 py-2 text-sm font-semibold">Ver localização no Google Maps</a>}
          </div>
          {product.status === "reservado" && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
              <p className="font-bold">Compra confirmada — entrega em 24 horas</p>
              <p className="mt-1">O produto está reservado para ti e indisponível para outros compradores. O vendedor deve combinar contigo e concluir a entrega dentro do prazo de 24 horas.{reservationExpiresAt ? ` Prazo indicado: ${new Date(reservationExpiresAt).toLocaleString("pt-PT")}.` : ""}</p>
            </div>
          )}
          {product.status === "aprovado" && (
            <form onSubmit={onReserve} className="space-y-3 rounded-2xl border border-primary/30 bg-card p-4">
              <div><h2 className="font-display text-lg font-black">Queres comprar este produto?</h2><p className="mt-1 text-sm text-muted-foreground">Ao confirmar a compra, o vendedor terá 24 horas para combinar e entregar o produto. O pagamento será feito diretamente entre vocês, através de um dos métodos indicados, e não dentro do Bazar do Bié.</p></div>
              <div className="rounded-xl border border-border bg-secondary/40 p-3"><p className="text-sm font-bold">Métodos de pagamento aceites pelo vendedor</p>{(product.sellers?.payment_methods??[]).length ? <div className="mt-2 flex flex-wrap gap-2">{(product.sellers?.payment_methods??[]).map((method:string)=><span key={method} className="rounded-full border border-primary/25 bg-primary/5 px-3 py-1 text-xs font-semibold">{method==="keche"?"Keche":method==="iban"?"Transferência bancária":method==="express"?"Multicaixa Express":method}</span>)}</div> : <p className="mt-1 text-sm text-muted-foreground">O vendedor ainda não indicou os métodos de pagamento aceites.</p>}</div>
              <label className="block space-y-1 text-sm font-semibold">Quantidade pretendida<input required type="number" min="1" max={product.quantity} step="1" value={purchaseQuantity} onChange={e=>setPurchaseQuantity(Math.max(1, Math.min(product.quantity, Number(e.target.value))))} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" /><span className="block text-xs font-normal text-muted-foreground">Disponíveis: {product.quantity} unidade(s).</span></label>
              <label className="block space-y-1 text-sm font-semibold">Nome completo<input required minLength={2} maxLength={120} value={buyerName} onChange={e=>setBuyerName(e.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" placeholder="O teu nome" /></label>
              <label className="block space-y-1 text-sm font-semibold">Telefone / WhatsApp para contacto<input required minLength={6} maxLength={40} value={buyerPhone} onChange={e=>setBuyerPhone(e.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" placeholder="+244 923 000 000" /></label>
              <label className="block space-y-1 text-sm font-semibold">Morada de entrega<input required minLength={3} maxLength={240} value={buyerAddress} onChange={e=>setBuyerAddress(e.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" placeholder="Bairro, rua e número da casa" /></label>
              <div className="rounded-2xl border border-primary/20 bg-primary/5 p-3">
                <p className="flex items-center gap-2 text-sm font-bold"><MapPin className="h-4 w-4 text-primary" /> Localização no Google Maps</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <a href={sellerMapsUrl || "#"} target="_blank" rel="noreferrer" aria-disabled={!sellerMapsUrl} onClick={e=>{if(!sellerMapsUrl)e.preventDefault();}} className="rounded-xl border border-border bg-background p-3 text-left text-sm hover:border-primary/40">
                    <span className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Vendedor / entrega</span>
                    <span className="mt-1 block font-semibold">{sellerLocation || "Localização não indicada"}</span>
                    <span className="mt-2 block text-xs text-primary">Abrir no Google Maps →</span>
                  </a>
                  <a href={buyerMapsUrl || "#"} target="_blank" rel="noreferrer" aria-disabled={!buyerMapsUrl} onClick={e=>{if(!buyerMapsUrl)e.preventDefault();}} className="rounded-xl border border-border bg-background p-3 text-left text-sm hover:border-primary/40">
                    <span className="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">Comprador</span>
                    <span className="mt-1 block font-semibold">{buyerAddress.trim() || "Preenche a tua morada acima"}</span>
                    <span className="mt-2 block text-xs text-primary">{buyerMapsUrl ? "Abrir no Google Maps →" : "Aguardando morada"}</span>
                  </a>
                </div>
                <GoogleMapsLocationPreview sellerLocation={sellerLocation} buyerLocation={buyerAddress} />
                {directionsUrl && <a href={directionsUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex w-full items-center justify-center rounded-xl bg-primary px-3 py-2.5 text-sm font-bold text-primary-foreground">Ver rota do comprador até ao vendedor no Google Maps</a>}
                <p className="mt-2 text-xs text-muted-foreground">O mapa mostra a localização pública do vendedor. Depois de preencheres a tua morada, passa a mostrar a rota entre o comprador e o vendedor. A localização do comprador não é usada antes de ser preenchida.</p>
              </div>
              <label className="block space-y-1 text-sm font-semibold">Pontos de referência públicos<textarea required minLength={3} maxLength={240} value={publicLandmarks} onChange={e=>setPublicLandmarks(e.target.value)} className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm" placeholder="Ex.: perto do hospital, mercado ou jardim municipal" /></label>
              <label className="block space-y-1 text-sm font-semibold">Forma de pagamento<select required value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value as "keche"|"iban"|"express")} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm">{(product.sellers?.payment_methods??[]).map((method:string)=><option key={method} value={method}>{method==="keche"?"Keche":method==="iban"?"Transferência bancária":method==="express"?"Multicaixa Express":method}</option>)}</select></label>
              <label className="flex items-start gap-2 text-sm"><input required type="checkbox" checked={acceptPurchase} onChange={e=>setAcceptPurchase(e.target.checked)} className="mt-1" /><span>Confirmo que quero comprar este produto, aceito combinar o pagamento diretamente com o vendedor usando um dos métodos indicados e compreendo que a entrega deve ocorrer em até 24 horas. Não farei pagamentos através da plataforma.</span></label>
              <button disabled={reserving || !(product.sellers?.payment_methods??[]).length || product.quantity < 1} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">{reserving ? "A confirmar compra…" : `Comprar ${purchaseQuantity} unidade(s)`}</button>
              <div className="border-t border-border pt-3">
                <p className="text-sm font-bold">Ou pague já online com cartão (Stripe)</p>
                <p className="mt-1 text-xs text-muted-foreground">Pagamento seguro processado pelo Stripe. Como o Stripe não suporta kwanzas, o valor é cobrado em dólares (conversão aproximada). Depois do pagamento, o pedido aparece no painel do vendedor e só a confirmação do vendedor atualiza o stock e a comissão.</p>
                <button
                  type="button"
                  disabled={payingOnline || buyerName.trim().length < 2 || buyerPhone.trim().length < 6 || buyerAddress.trim().length < 3 || publicLandmarks.trim().length < 3 || !acceptPurchase || product.quantity < 1}
                  onClick={async () => {
                    setPayingOnline(true);
                    try {
                      const { url } = await runStripeCheckout({ data: { productId: id, buyerName: buyerName.trim(), buyerPhone: buyerPhone.trim(), buyerAddress: buyerAddress.trim(), publicLandmarks: publicLandmarks.trim(), quantity: purchaseQuantity } });
                      window.location.href = url;
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : "Não foi possível iniciar o pagamento online.");
                      setPayingOnline(false);
                    }
                  }}
                  className="mt-2 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-primary bg-primary/10 px-4 py-3 text-sm font-bold text-primary disabled:opacity-50"
                >
                  {payingOnline ? "A abrir o pagamento…" : `Pagar online ${formatKz(product.price * purchaseQuantity)}`}
                </button>
                <p className="mt-1 text-xs text-muted-foreground">Preenche os teus dados, a morada e os pontos de referência acima e confirma a compra antes de pagar online.</p>
              </div>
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
                <p className="text-xs text-muted-foreground">{product.sellers.municipality} · Ver todos os produtos</p>
              </div>
            </Link>
          )}
          <p className="text-xs text-muted-foreground">
            A entrega deve ocorrer num local público indicado acima. Publicado em {formatDate(product.created_at)}.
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
