import { buyerContactSchema } from "@/lib/buyer-contact";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ArrowLeft, Minus, Plus, ShoppingCart, Trash2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { EmptyState } from "@/components/product-grid";
import { ProvinceMunicipalitySelect } from "@/components/ProvinceMunicipalitySelect";
import { isProductDeliveryCovered, productDiscountPercent, useMunicipalities } from "@/lib/queries";
import { useSignedImageUrls } from "@/lib/images";
import { formatKz } from "@/lib/format";
import { getPublicProductDetail, reserveCartProducts, submitBuyerReferencePaymentProof } from "@/lib/seller.functions";
import { useCart } from "@/lib/cart";
import { getProductAffiliateCode } from "@/lib/affiliate-attribution";

export const Route = createFileRoute("/carrinho")({
  head: () => ({ meta: [{ title: "O meu carrinho — Bazar do Bié" }, { name: "robots", content: "noindex" }] }),
  component: CartPage,
});

type CartProduct = NonNullable<Awaited<ReturnType<typeof getPublicProductDetail>>>;
type PaymentMethod = "keche" | "iban" | "express" | "reference";
const paymentLabel: Record<PaymentMethod, string> = { keche: "CASH no acto da entrega", iban: "Transferência bancária no acto da entrega", express: "Multicaixa Express no acto da entrega", reference: "Pagamento antecipado por referência" };

function CartPage() {
  const { items, count, setQuantity, removeItem, clearCart } = useCart();
  const { data: municipalities } = useMunicipalities();
  const getProduct = useServerFn(getPublicProductDetail);
  const checkout = useServerFn(reserveCartProducts);
  const submitReferenceProof = useServerFn(submitBuyerReferencePaymentProof);
  const [buyerName, setBuyerName] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [buyerAlternatePhone, setBuyerAlternatePhone] = useState("");
  const [buyerStreet, setBuyerStreet] = useState("");
  const [buyerProvince, setBuyerProvince] = useState("Bié");
  const [buyerMunicipality, setBuyerMunicipality] = useState("Kuito");
  const [landmarks, setLandmarks] = useState("");
  const [buyerWhatsAppConsent, setBuyerWhatsAppConsent] = useState(false);
  const [paymentMethods, setPaymentMethods] = useState<Record<string, PaymentMethod>>({});
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [createdOrders, setCreatedOrders] = useState<Array<{ id: string; trackingCode: string; productName: string; quantity: number; unitPrice?: number; deliveryFee?: number; paymentMethod?: string }>>([]);
  const [proofBusyId, setProofBusyId] = useState("");
  const [proofFiles, setProofFiles] = useState<Record<string, File | null>>({});

  const productsQuery = useQuery({
    queryKey: ["cart-products", items.map((item) => item.productId).join(",")],
    enabled: items.length > 0,
    queryFn: async () => Promise.all(items.map((item) => getProduct({ data: { productId: item.productId } }))),
    staleTime: 15_000,
  });
  const products = (productsQuery.data ?? []).filter((product): product is CartProduct => Boolean(product));
  const productById = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);
  const imagePaths = products.flatMap((product) => [...product.product_images.map((image) => image.url), ...((product as any).variants ?? []).map((variant: any) => variant.image_url)]);
  const { data: imageUrls } = useSignedImageUrls(imagePaths);
  const checkoutLines = useMemo(() => items.flatMap((item) => {
    const product = productById.get(item.productId);
    if (!product) return [];
    const configuredOptions = Array.isArray((product as any).payment_options)
      ? (product as any).payment_options as string[]
      : ["delivery", "advance"];
    const sellerMethods = (product.sellers?.payment_methods ?? []) as PaymentMethod[];
    const methods = [
      ...(configuredOptions.includes("delivery") ? sellerMethods.filter((method) => method !== "reference") : []),
      ...(configuredOptions.includes("advance") && sellerMethods.includes("reference") ? ["reference" as const] : []),
    ];
    return [{
      key: `${item.productId}:${item.variantId ?? ""}`,
      item,
      product,
      methods: [...new Set(methods)] as PaymentMethod[],
    }];
  }), [items, productById]);

  useEffect(() => {
    setPaymentMethods((current) => {
      const next = { ...current };
      let changed = false;
      for (const line of checkoutLines) {
        const firstMethod = line.methods.find((method) => method !== "reference") ?? line.methods[0];
        const currentMethod = next[line.key];
        if (firstMethod && (!currentMethod || !line.methods.includes(currentMethod))) {
          next[line.key] = firstMethod;
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [checkoutLines]);

  const total = items.reduce((sum, item) => {
    const product = productById.get(item.productId);
    if (!product) return sum;
    const covered = isProductDeliveryCovered(product, buyerMunicipality, buyerProvince);
    const deliveryFee = covered ? Number(product.delivery_fee || 0) : 0;
    const variant = item.variantId ? ((product as any).variants ?? []).find((entry: any) => entry.id === item.variantId) : null;
    return sum + Number(variant?.price ?? product.price) * item.quantity + deliveryFee;
  }, 0);
  const unavailableCount = items.filter((item) => !productById.has(item.productId)).length;
  const invalidStock = items.some((item) => {
    const product = productById.get(item.productId);
    const productVariants = (product as any)?.variants ?? [];
    const variant = item.variantId ? productVariants.find((entry: any) => entry.id === item.variantId) : null;
    const hasVariants = productVariants.length > 0;
    return !product || product.status !== "aprovado" ||
      (hasVariants ? (!variant || item.quantity > Number(variant.quantity || 0)) : item.quantity > Number(product.quantity || 0));
  });
  const invalidMinimum = items.some((item) => {
    const product = productById.get(item.productId);
    return !!product && item.quantity < Math.max(1, Number(product.min_order_quantity || 1));
  });
  const missingPaymentMethod = checkoutLines.some((line) => !line.methods.length || !paymentMethods[line.key] || !line.methods.includes(paymentMethods[line.key] as PaymentMethod));

  async function onCheckout(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (unavailableCount || invalidStock) {
      toast.error("Remove ou ajusta os produtos indisponíveis antes de finalizar.");
      return;
    }
    if (invalidMinimum) {
      toast.error("Um ou mais produtos não atingem a quantidade mínima exigida pelo vendedor.");
      return;
    }
    if (missingPaymentMethod) {
      toast.error("Um ou mais produtos não têm um método de pagamento disponível para a modalidade publicada.");
      return;
    }
    const checkoutItems = items.flatMap((item) => {
      const product = productById.get(item.productId);
      const paymentMethod = product ? paymentMethods[`${item.productId}:${item.variantId ?? ""}`] : undefined;
      return product && paymentMethod
        ? [{ productId: item.productId, variantId: item.variantId ?? null, quantity: item.quantity, paymentMethod, affiliateCode: getProductAffiliateCode(item.productId) }]
        : [];
    });
    if (checkoutItems.length !== items.length) {
      toast.error("Não foi possível validar os métodos de pagamento do carrinho.");
      return;
    }
    const contacts = buyerContactSchema.safeParse({ buyerPhone, buyerAlternatePhone });
    if (!contacts.success) {
      toast.error(contacts.error.issues[0]?.message || "Indica telefones válidos.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await checkout({ data: {
        items: checkoutItems,
        buyerName, ...contacts.data,
        buyerAddress: [buyerStreet.trim(), buyerMunicipality, buyerProvince].filter(Boolean).join(", "),
        buyerMunicipality,
        buyerProvince,
        publicLandmarks: landmarks,
        buyerWhatsAppConsent,
      } });
      setCreatedOrders(result.reservations);
      clearCart();
      setSuccess(true);
      toast.success(`${result.reservations.length} pedido(s) registado(s) com sucesso.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível finalizar o carrinho.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-4xl space-y-5 px-3 pb-28 pt-5 sm:px-5">
        <div className="flex items-center gap-3">
          <Link to="/" aria-label="Voltar aos produtos" className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card"><ArrowLeft className="h-5 w-5" /></Link>
          <div><h1 className="font-display text-2xl font-black">O meu carrinho</h1><p className="text-sm text-muted-foreground">${count} artigo(s) no carrinho</p></div>
        </div>

        {success ? (
          <section className="rounded-2xl border border-emerald-500/25 bg-card p-6 text-center">
            <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-500" />
            <h2 className="mt-3 font-display text-xl font-black">Pedidos registados com sucesso</h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">As encomendas foram separadas por vendedor. Guarda o código de cada uma para acompanhares o estado sem criar conta.</p>
            <div className="mt-5 space-y-3 text-left">
              {createdOrders.map((order) => <article key={order.id} className="rounded-xl border border-border bg-background p-4">
                <p className="font-semibold">{order.productName} <span className="text-xs font-normal text-muted-foreground">· {order.quantity} unidade(s)</span></p>
                <p className="mt-2 text-xs text-muted-foreground">Código de acompanhamento</p>
                <p className="mt-1 select-all font-mono text-lg font-black tracking-widest">{order.trackingCode || "Código indisponível"}</p>
                {order.trackingCode && <button type="button" onClick={() => { void navigator.clipboard.writeText(order.trackingCode).then(() => toast.success("Código copiado."), () => toast.error("Não foi possível copiar o código.")); }} className="mt-2 text-xs font-semibold text-primary">Copiar código</button>}
                {order.paymentMethod === "reference" && <div className="mt-3 space-y-3 rounded-xl border border-primary/20 bg-primary/5 p-3">
                  <p className="text-sm font-bold">Dados para pagamento por referência</p><p className="text-xs leading-5 text-muted-foreground">Pague o valor exacto indicado e envie o comprovativo. A encomenda só avança depois da validação administrativa.</p>
                  <p className="text-xs text-muted-foreground">Valor a pagar: {formatKz(Number(order.unitPrice ?? 0) * order.quantity + Number(order.deliveryFee ?? 0))}</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="rounded-lg border border-border bg-background p-2"><p className="text-[11px] text-muted-foreground">Entidade (EDES)</p><p className="font-mono font-bold">10116</p><button type="button" className="text-xs font-semibold text-primary" onClick={() => void navigator.clipboard.writeText("10116")}>Copiar entidade</button></div>
                    <div className="rounded-lg border border-border bg-background p-2"><p className="text-[11px] text-muted-foreground">Referência</p><p className="font-mono font-bold">926892288</p><button type="button" className="text-xs font-semibold text-primary" onClick={() => void navigator.clipboard.writeText("926892288")}>Copiar referência</button></div>
                  </div>
                  <label className="block space-y-1 text-xs font-semibold">Comprovativo (JPG, PNG, WEBP ou PDF; máximo 5 MB)
                    <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => setProofFiles((current) => ({ ...current, [order.id]: event.target.files?.[0] ?? null }))} className="block w-full text-xs"/>
                  </label>
                  <button type="button" disabled={proofBusyId === order.id || !proofFiles[order.id] || !order.trackingCode} onClick={async () => {
                    const file = proofFiles[order.id];
                    if (!file) return;
                    if (file.size > 5 * 1024 * 1024) { toast.error("O comprovativo não pode exceder 5 MB."); return; }
                    setProofBusyId(order.id);
                    try {
                      const base64 = await new Promise<string>((resolve, reject) => {
                        const reader = new FileReader();
                        reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
                        reader.onerror = () => reject(new Error("Não foi possível ler o ficheiro."));
                        reader.readAsDataURL(file);
                      });
                      await submitReferenceProof({ data: { trackingCode: order.trackingCode, buyerPhone, mimeType: file.type as "image/jpeg"|"image/png"|"image/webp"|"application/pdf", base64 } });
                      toast.success("Comprovativo enviado. O pagamento aguarda validação administrativa.");
                      setProofFiles((current) => ({ ...current, [order.id]: null }));
                    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível enviar o comprovativo."); }
                    finally { setProofBusyId(""); }
                  }} className="inline-flex min-h-10 w-full items-center justify-center rounded-lg bg-primary px-3 py-2 text-xs font-bold text-primary-foreground disabled:opacity-50">{proofBusyId === order.id ? "A enviar comprovativo…" : "Enviar comprovativo"}</button>
                  <p className="text-[11px] text-muted-foreground">O envio do ficheiro não confirma o pagamento. A equipa verificará a entrada do valor antes de autorizar a loja.</p>
                </div>}
              </article>)}
            </div>
            <Link to="/acompanhar-encomenda" className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl border border-primary px-5 py-3 text-sm font-bold text-primary">Acompanhar encomenda</Link>
            <Link to="/" className="ml-2 mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground">Continuar a comprar</Link>
          </section>
        ) : items.length === 0 ? (
          <section className="rounded-2xl border border-border bg-card p-8 text-center">
            <ShoppingCart className="mx-auto h-12 w-12 text-muted-foreground" />
            <h2 className="mt-3 font-display text-lg font-bold">O carrinho está vazio</h2>
            <p className="mt-1 text-sm text-muted-foreground">Adiciona produtos de diferentes vendedores e reúne tudo aqui.</p>
            <Link to="/" className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground">Explorar produtos</Link>
          </section>
        ) : (
          <>
            {productsQuery.isLoading ? <EmptyState>A carregar os produtos do carrinho…</EmptyState> : productsQuery.isError ? <EmptyState>Não foi possível actualizar os produtos do carrinho. Tenta novamente.</EmptyState> : (
              <div className="space-y-3">
                {items.map((item) => {
                  const product = productById.get(item.productId);
                  if (!product) return <section key={`${item.productId}:${item.variantId ?? ""}`} className="rounded-2xl border border-destructive/30 bg-card p-4"><p className="font-semibold">Produto indisponível</p><p className="mt-1 text-sm text-muted-foreground">Este produto já não está disponível ou foi removido.</p><button type="button" onClick={() => removeItem(item.productId, item.variantId)} className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-destructive"><Trash2 className="h-4 w-4" /> Remover</button></section>;
                  const selectedVariant = item.variantId ? ((product as any).variants ?? []).find((entry: any) => entry.id === item.variantId) : null;
                  const imagePath = selectedVariant?.image_url ?? [...product.product_images].sort((a,b) => a.position-b.position)[0]?.url;
                  const imageUrl = imagePath ? imageUrls?.[imagePath] : null;
                  const stock = Number(selectedVariant?.quantity ?? product.quantity ?? 0);
                  const unitPrice = Number(selectedVariant?.price ?? product.price);
                  const minimum = Math.max(1, Number(product.min_order_quantity || 1));
                  const covered = isProductDeliveryCovered(product, buyerMunicipality, buyerProvince);
                  const deliveryFee = covered ? Number(product.delivery_fee || 0) : 0;
                  const lineTotal = unitPrice * item.quantity + deliveryFee;
                  const discount = selectedVariant ? 0 : productDiscountPercent(product.original_price, Number(product.price));
                  return <section key={`${item.productId}:${item.variantId ?? ""}`} className="flex gap-3 rounded-2xl border border-border bg-card p-3 sm:p-4">
                    <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-secondary">{imageUrl ? <img src={imageUrl} alt={product.name} className="h-full w-full object-contain" /> : <div className="grid h-full place-items-center text-xs text-muted-foreground">Sem foto</div>}</div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-bold">{product.name}</p>
                      {selectedVariant && <p className="mt-1 text-xs font-semibold text-primary">Opção: {selectedVariant.label}</p>}
                      {selectedVariant && <p className="mt-1 text-xs font-semibold text-primary">Opção: {selectedVariant.label}</p>}
                      <p className="mt-1 text-xs text-muted-foreground">{product.sellers?.store_name || product.sellers?.full_name || "Vendedor"}</p>
                      {discount>0&&<p className="mt-1 text-xs"><span className="text-muted-foreground line-through">{formatKz(Number(product.original_price))}</span> <span className="font-bold text-rose-600">{discount}% desconto</span></p>}
                      <p className="mt-1 font-display text-lg font-black text-primary">{formatKz(lineTotal)}</p>
                      <p className="text-xs text-muted-foreground">{formatKz(unitPrice)} por unidade · Disponíveis: {stock}</p>
                      {covered ? (
                        <p className="mt-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                          {deliveryFee > 0 ? `Taxa de entrega: ${formatKz(deliveryFee)}, cobrada uma vez por encomenda.` : "Entrega gratuita na área definida pelo vendedor."}
                        </p>
                      ) : (
                        <p className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-300">Entrega a negociar com o vendedor; a taxa não está incluída no total.</p>
                      )}
                      <p className="mt-1 flex items-center gap-1 text-[10px] font-semibold text-sky-700 dark:text-sky-300">Entrega coordenada pelo Bazar do Bié Express</p>
                      <p className="mt-1 text-[10px] text-muted-foreground">Pagamento disponível conforme modalidade seleccionada no checkout · Mínimo: {minimum} unidade(s)</p>
                      {item.quantity > stock && <p className="mt-1 text-xs font-semibold text-destructive">Quantidade superior ao stock disponível.</p>}
                      {item.quantity < minimum && <p className="mt-1 text-xs font-semibold text-destructive">A quantidade mínima deste produto é {minimum}.</p>}
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-2 rounded-lg border border-border px-2 py-1">
                          <button type="button" aria-label="Diminuir quantidade" disabled={item.quantity <= minimum} onClick={() => setQuantity(item.productId, item.quantity - 1, item.variantId)} className="disabled:opacity-40"><Minus className="h-4 w-4" /></button>
                          <span className="min-w-5 text-center text-sm font-bold">{item.quantity}</span>
                          <button type="button" aria-label="Aumentar quantidade" disabled={item.quantity >= 100000} onClick={() => setQuantity(item.productId, item.quantity + 1, item.variantId)}><Plus className="h-4 w-4" /></button>
                        </div>
                        <button type="button" onClick={() => removeItem(item.productId, item.variantId)} className="inline-flex items-center gap-1 text-xs font-semibold text-destructive"><Trash2 className="h-4 w-4" /> Remover</button>
                      </div>
                    </div>
                  </section>;
                })}
              </div>
            )}

            {checkoutLines.length > 0 && <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
              <div>
                <h2 className="font-display text-lg font-black">Forma de pagamento por produto</h2>
                <p className="mt-1 text-sm text-muted-foreground">As opções apresentadas respeitam a modalidade definida pelo vendedor para cada produto.</p>
              </div>
              {checkoutLines.map((line) => {
                const selectedMethod = paymentMethods[line.key];
                return <div key={line.key} className="space-y-2 rounded-xl border border-border bg-background p-3">
                  <p className="font-semibold">{line.product.name}</p>
                  {line.item.variantId && <p className="text-xs text-muted-foreground">Opção seleccionada no produto</p>}
                  <label className="block space-y-1 text-sm font-semibold">
                    Método de pagamento
                    <select value={selectedMethod || ""} onChange={(event) => setPaymentMethods((current) => ({ ...current, [line.key]: event.target.value as PaymentMethod }))} className="h-11 w-full rounded-xl border border-border bg-card px-3">
                      <option value="" disabled>Escolher modalidade de pagamento</option>
                      {line.methods.map((method) => <option key={method} value={method}>{paymentLabel[method]}</option>)}
                    </select>
                  </label>
                  {selectedMethod === "reference" ? (
                    <p className="text-xs leading-5 text-primary">Pagamento antecipado através da referência da plataforma. Os dados de pagamento e o envio do comprovativo serão apresentados depois de registar a encomenda.</p>
                  ) : selectedMethod ? (
                    <p className="text-xs leading-5 text-muted-foreground">O pagamento será efectuado no acto da entrega, através do método seleccionado.</p>
                  ) : (
                    <p className="text-xs leading-5 text-destructive">Este produto não tem um método de pagamento disponível para a modalidade configurada.</p>
                  )}
                </div>;
              })}
            </section>}

            <form onSubmit={onCheckout} className="space-y-3 rounded-2xl border border-border bg-card p-4">
              <h2 className="font-display text-lg font-black">Dados para a encomenda</h2>
              <label className="block space-y-1 text-sm font-semibold">Nome completo<input required minLength={2} maxLength={120} value={buyerName} onChange={(event) => setBuyerName(event.target.value)} placeholder="O teu nome" className="h-11 w-full rounded-xl border border-border bg-background px-3" /></label>
              <label className="block space-y-1 text-sm font-semibold">WhatsApp / telefone principal<input type="tel" autoComplete="tel" required minLength={6} maxLength={40} value={buyerPhone} onChange={(event) => setBuyerPhone(event.target.value)} placeholder="+244 923 000 000" className="h-11 w-full rounded-xl border border-border bg-background px-3" /></label>
              <label className="block space-y-1 text-sm font-semibold">Telefone alternativo (opcional)<input type="tel" maxLength={40} value={buyerAlternatePhone} onChange={(event) => setBuyerAlternatePhone(event.target.value)} placeholder="+244 923 000 000" className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" /><span className="block text-xs font-normal text-muted-foreground">Pode ser o mesmo número ou outro número onde possamos contactar-te.</span></label>
              <label className="block space-y-1 text-sm font-semibold">Morada de entrega<input required minLength={3} maxLength={150} value={buyerStreet} onChange={(event) => setBuyerStreet(event.target.value)} placeholder="Bairro, rua e número da casa" className="h-11 w-full rounded-xl border border-border bg-background px-3" /></label>
              <ProvinceMunicipalitySelect municipalities={municipalities ?? []} value={buyerMunicipality} onChange={setBuyerMunicipality} onProvinceChange={setBuyerProvince} className="h-11 w-full rounded-xl border border-border bg-background px-3" provinceLabel="Província de entrega" municipalityLabel="Município de entrega" />
              <label className="block space-y-1 text-sm font-semibold">Pontos de referência públicos<textarea required minLength={3} maxLength={240} value={landmarks} onChange={(event) => setLandmarks(event.target.value)} placeholder="Ex.: perto do hospital, mercado ou jardim municipal" className="w-full rounded-xl border border-border bg-background px-3 py-2" /></label>
              <label className="flex items-start gap-3 rounded-xl border border-border p-3 text-sm font-medium">
                <input type="checkbox" checked={buyerWhatsAppConsent} onChange={(event) => setBuyerWhatsAppConsent(event.target.checked)} className="mt-0.5 h-4 w-4 accent-primary" />
                <span>Quero receber pelo WhatsApp a confirmação e as actualizações desta encomenda do Bazar do Bié.</span>
              </label>
              <div className="flex items-center justify-between border-t border-border pt-3"><span className="text-sm font-semibold">Total dos produtos e entregas incluídas</span><strong className="font-display text-xl font-black text-primary">{formatKz(total)}</strong></div>
              <p className="text-xs leading-5 text-muted-foreground">Cada produto utiliza apenas os métodos permitidos na sua publicação. As encomendas com pagamento por referência ficam pendentes até a administração validar o comprovativo; as restantes são pagas no acto da entrega.</p>
              <button type="submit" disabled={submitting || productsQuery.isLoading || productsQuery.isError || invalidStock || invalidMinimum || missingPaymentMethod || unavailableCount > 0 || !products.length} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">{submitting ? "A registar encomendas…" : "Finalizar encomenda"}</button>
            </form>
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
