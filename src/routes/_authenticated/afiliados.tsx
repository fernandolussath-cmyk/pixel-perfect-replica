import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import {
  Copy, Link2, Package, ShoppingBag, Wallet, Users, BadgeCheck,
  Share2, Gift, Clock3, BookOpen, CheckCircle2, MessageCircle,
  Banknote, ChevronDown,
} from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/hooks/use-session";
import { formatDateTime, formatKz } from "@/lib/format";
import { firstImage } from "@/lib/queries";
import { useSignedImageUrls } from "@/lib/images";
import {
  getAffiliateDashboard, requestAffiliatePayout, submitAffiliateSubscriptionRequest,
} from "@/lib/affiliate.functions";

export const Route = createFileRoute("/_authenticated/afiliados")({
  head: () => ({ meta: [{ title: "Programa de afiliados — Bazar do Bié" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: AffiliatePage,
});

const primary = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-primary px-3.5 py-2.5 text-sm font-bold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";
const outline = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-semibold transition hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-50";
const panel = "rounded-2xl border border-border bg-card p-4 sm:p-5";
const statusClasses: Record<string,string> = {
  aguarda_entrega: "bg-amber-500/10 text-amber-700",
  disponivel: "bg-emerald-500/10 text-emerald-700",
  solicitada: "bg-blue-500/10 text-blue-700",
  paga: "bg-emerald-600/10 text-emerald-700",
  anulada: "bg-slate-500/10 text-slate-600",
  aguarda_confirmacao: "bg-amber-500/10 text-amber-700",
  em_analise: "bg-amber-500/10 text-amber-700",
  em_processamento: "bg-blue-500/10 text-blue-700",
  pago: "bg-emerald-600/10 text-emerald-700",
  rejeitado: "bg-rose-500/10 text-rose-700",
  cancelado: "bg-slate-500/10 text-slate-600",
};
const statusLabels: Record<string,string> = {
  aguarda_entrega: "A aguardar entrega", disponivel: "Disponível", solicitada: "Reservada para levantamento",
  paga: "Paga", anulada: "Cancelada", aguarda_confirmacao: "Em análise administrativa",
  em_analise: "Pendente", em_processamento: "Em processamento", pago: "Pago",
  rejeitado: "Rejeitado", cancelado: "Cancelado",
};

function StatusPill({ status }: { status: string }) {
  return <span className={"inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold " + (statusClasses[status] || "bg-secondary text-muted-foreground")}>{statusLabels[status] || status}</span>;
}

function AffiliatePage() {
  const { user } = useSession();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [payoutAmount, setPayoutAmount] = useState("");
  const [accountHolder, setAccountHolder] = useState("");
  const [bankName, setBankName] = useState("");
  const [bankAccount, setBankAccount] = useState("");
  const [createdPayout, setCreatedPayout] = useState<{ id:string; amount:number; createdAt:string } | null>(null);
  const getDashboard = useServerFn(getAffiliateDashboard);
  const requestPayout = useServerFn(requestAffiliatePayout);
  const query = useQuery({
    queryKey: ["affiliate-dashboard", user?.id],
    enabled: !!user,
    queryFn: () => getDashboard(),
    staleTime: 10000,
    refetchInterval: 30000,
  });
  const data = query.data;
  const affiliate = data?.affiliate;
  const imagePaths = useMemo(
    () => (data?.availableProducts ?? []).map((p: any) => firstImage(p)).filter(Boolean) as string[],
    [data?.availableProducts],
  );
  const { data: imageUrls } = useSignedImageUrls(imagePaths);

  async function copyText(value: string, success: string) {
    try { await navigator.clipboard.writeText(value); toast.success(success); }
    catch { toast.error("Não foi possível copiar. Tenta novamente no navegador."); }
  }

  const directAvailable = Number(
    data?.totals.directAvailable ??
    Math.max(0, Number(data?.totals.available ?? 0) - Number(data?.totals.rewardAvailable ?? 0)),
  );
  const rewardAvailable = Number(data?.totals.rewardAvailable ?? 0);
  const available = Number(data?.totals.available ?? 0);
  const dailyLimit = Number(data?.settings?.daily_payout_limit_kz ?? 25000);
  const minimum = Number(data?.settings?.minimum_payout_kz ?? 5000);
  const dailyRemaining = Math.max(0, dailyLimit - Number(data?.dailyUsed ?? 0));
  const maxRequest = Math.min(available, dailyRemaining);
  const profileName = data?.profile?.full_name || user?.user_metadata?.["full_name"] || user?.user_metadata?.["name"] || user?.email || "Afiliado";
  const whatsapp = String(data?.whatsapp ?? "").replace(/[^0-9]/g, "");

  const productLink = (productId: string) =>
    window.location.origin + "/produto/" + productId + "?ref=" + encodeURIComponent(affiliate?.code || "");
  const recruitmentLink = affiliate
    ? (typeof window !== "undefined" ? window.location.origin : "") + "/auth?affiliate_ref=" + encodeURIComponent(affiliate.code)
    : "";

  async function requestWithdrawal() {
    const amount = Number(payoutAmount.replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) { toast.error("Introduz um valor válido."); return; }
    if (amount < minimum) { toast.error("O valor mínimo por levantamento é " + formatKz(minimum) + "."); return; }
    if (amount > available) { toast.error("O valor ultrapassa o saldo disponível."); return; }
    if (amount > dailyRemaining) { toast.error("O valor ultrapassa o limite diário ainda disponível."); return; }
    if (!accountHolder.trim() || !bankName.trim() || !bankAccount.trim()) {
      toast.error("Preenche o titular, o banco e o IBAN ou número de conta.");
      return;
    }
    setBusy(true);
    try {
      const clientRequestKey = crypto.randomUUID();
      const result = await requestPayout({ data: { amountKz: amount, clientRequestKey } });
      const createdAt = new Date().toISOString();
      setCreatedPayout({ id: result.requestId, amount, createdAt });
      await qc.invalidateQueries({ queryKey: ["affiliate-dashboard", user?.id] });
      toast.success("Pedido registado e saldo reservado. Falta enviar os dados bancários pelo WhatsApp.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível solicitar o levantamento.");
    } finally { setBusy(false); }
  }

  const withdrawalMessage = createdPayout ? [
    "PEDIDO DE LEVANTAMENTO — BAZAR DO BIÉ",
    "",
    "Afiliado: " + profileName,
    "Código: " + (affiliate?.code || ""),
    "Pedido: " + createdPayout.id,
    "Valor: " + formatKz(createdPayout.amount),
    "Data: " + formatDateTime(createdPayout.createdAt),
    "",
    "DADOS PARA PAGAMENTO",
    "Titular: " + accountHolder.trim(),
    "Banco: " + bankName.trim(),
    "IBAN / Conta: " + bankAccount.trim(),
    "",
    "Solicito o processamento deste levantamento. Sei que a abertura desta conversa não confirma o envio da mensagem."
  ].join("\n") : "";
  async function openWithdrawalWhatsApp() {
    if (!whatsapp || !createdPayout) return;
    const encodedMessage = encodeURIComponent(withdrawalMessage);
    // Include the complete message in the WhatsApp URL as a reliable fallback
    // for mobile browsers/webviews where clipboard access is restricted.
    const whatsappUrl = "https://wa.me/" + whatsapp + "?text=" + encodedMessage;
    let copied = false;

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(withdrawalMessage);
        copied = true;
      }
    } catch { /* Clipboard may be denied by browser/app permissions. */ }

    if (!copied) {
      try {
        const textarea = document.createElement("textarea");
        textarea.value = withdrawalMessage;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.top = "0";
        textarea.style.left = "-10000px";
        textarea.style.width = "1px";
        textarea.style.height = "1px";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        textarea.setSelectionRange(0, textarea.value.length);
        copied = document.execCommand("copy");
        textarea.remove();
      } catch { copied = false; }
    }

    // The text is prefilled in WhatsApp even if clipboard copying fails.
    window.location.href = whatsappUrl;
    if (copied) toast.success("Dados bancários copiados e mensagem preparada no WhatsApp. Confirma e envia a mensagem.");
    else toast.info("Mensagem e dados bancários preparados no WhatsApp. Se não aparecerem, usa a pré-visualização para copiar.");
  }
  async function shareProduct(product: any) {
    const url = productLink(product.id);
    const shareText = "Produto no Bazar do Bié: " + product.name + "\n" + url;
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ title: product.name, text: shareText, url });
        return;
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") return;
      }
    }
    window.open("https://wa.me/?text=" + encodeURIComponent(shareText), "_blank", "noopener,noreferrer");
  }

  if (query.isLoading) return <main className="min-h-screen bg-background p-4"><div className="mx-auto max-w-6xl animate-pulse rounded-2xl border border-border bg-card p-8 text-sm text-muted-foreground">A carregar o Programa de Afiliados…</div></main>;
  if (query.isError) return <main className="min-h-screen bg-background p-4"><div className="mx-auto max-w-2xl rounded-2xl border border-destructive/30 bg-card p-5 text-sm text-destructive">Não foi possível carregar a tua área de afiliado. <button className="underline" onClick={() => void query.refetch()}>Tentar novamente</button></div></main>;

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5">
          <div><Link to="/" className="text-xs font-semibold text-primary">← Voltar ao Bazar do Bié</Link><p className="mt-1 font-display text-lg font-black sm:text-xl">Programa de Afiliados</p></div>
          <Link to="/painel" className={outline}>Meu painel</Link>
        </div>
      </header>
      <div className="mx-auto max-w-6xl space-y-4 px-3 py-5 sm:space-y-5 sm:px-5 sm:py-7">
        <section className="rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card p-4 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="max-w-2xl">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-primary">Partilha. Gera vendas. Recebe comissões.</p>
              <h1 className="mt-1.5 font-display text-2xl font-black sm:text-3xl">A tua actividade de afiliado</h1>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">Promove produtos autorizados, acompanha resultados e recebe por vendas entregues e confirmadas.</p>
            </div>
            {affiliate && <span className={"inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold "+(data?.promotionAllowed?"bg-emerald-500/10 text-emerald-700":data?.subscriptionRequestStatus==="suspended"?"bg-rose-500/10 text-rose-700":"bg-amber-500/10 text-amber-700")}><BadgeCheck className="h-4 w-4"/>{data?.promotionAllowed?"Conta activa":data?.subscriptionRequestStatus==="suspended"?"Conta bloqueada":data?.subscriptionRequestStatus==="expired"?"Adesão expirada":data?.subscriptionRequestStatus==="pending"?"Adesão em análise":"Adesão necessária"}</span>}
          </div>
        </section>

        {!affiliate ? (
          <AffiliateSubscriptionCheckout user={user} subscriptionStatus={data?.subscriptionRequestStatus} whatsapp={whatsapp} />
        ) : (
          <>
            {!data?.promotionAllowed && data?.subscriptionRequestStatus !== "suspended" && (
              <AffiliateSubscriptionCheckout user={user} subscriptionStatus={data?.subscriptionRequestStatus} whatsapp={whatsapp} />
            )}
            {data?.subscriptionRequestStatus === "suspended" && (
              <section className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
                <p className="text-sm font-bold text-destructive">Conta de afiliado bloqueada</p>
                <p className="mt-1 text-sm text-muted-foreground">{affiliate.block_reason || "A administração suspendeu temporariamente as actividades de promoção. Contacta a equipa para esclarecimentos."}</p>
                <p className="mt-2 text-xs text-muted-foreground">O histórico e os valores legitimamente ganhos permanecem preservados. Podes continuar a consultar e solicitar o pagamento do saldo disponível.</p>
              </section>
            )}
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <article className="rounded-2xl border border-primary/25 bg-primary/5 p-4 sm:col-span-2">
                <p className="text-xs font-semibold text-muted-foreground">Saldo disponível para levantamento</p>
                <p className="mt-1 font-display text-3xl font-black text-primary">{formatKz(available)}</p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground"><span>Produtos: {formatKz(directAvailable)}</span><span>Recrutamento: {formatKz(rewardAvailable)}</span></div>
              </article>
              <Stat icon={<ShoppingBag className="h-4 w-4"/>} label="Vendas atribuídas" value={String(data?.totals.directSales ?? 0)}/>
              <Stat icon={<Link2 className="h-4 w-4"/>} label="Cliques únicos" value={String(data?.clicks ?? 0)}/>
              <Stat icon={<Clock3 className="h-4 w-4"/>} label="A aguardar entrega" value={formatKz(data?.totals.pending ?? 0)}/>
              <Stat icon={<Banknote className="h-4 w-4"/>} label="Total pago" value={formatKz(data?.totals.paid ?? 0)}/>
            </section>

            <section className={panel}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">O teu código individual</p><p className="mt-1 font-mono text-2xl font-black tracking-wider">{affiliate.code}</p><p className="mt-1 text-xs text-muted-foreground">A atribuição das vendas continua válida por 30 dias neste dispositivo.</p></div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={outline} disabled={!data?.promotionAllowed} onClick={() => void copyText(affiliate.code, "Código copiado.")}><Copy className="h-4 w-4"/>Copiar código</button>
                  <button type="button" className={primary} disabled={!data?.promotionAllowed} onClick={() => void copyText(window.location.origin + "/auth?affiliate_ref=" + encodeURIComponent(affiliate.code), "Link de recrutamento copiado.")}><Users className="h-4 w-4"/>Convidar afiliados</button>
                </div>
              </div>
            </section>

            <section className="grid gap-4 lg:grid-cols-[1.15fr_.85fr]">
              <div className={panel}>
                <div className="flex items-center gap-2"><Wallet className="h-5 w-5 text-primary"/><h2 className="font-display text-lg font-black">Solicitar levantamento</h2></div>
                <p className="mt-1 text-sm text-muted-foreground">Escolhe quanto pretendes levantar. O saldo reservado deixa de estar disponível para outros pedidos.</p>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-3">
                  <div className="rounded-xl bg-secondary/60 p-3"><span className="text-muted-foreground">Saldo disponível</span><strong className="mt-1 block text-sm">{formatKz(available)}</strong></div>
                  <div className="rounded-xl bg-secondary/60 p-3"><span className="text-muted-foreground">Mínimo por pedido</span><strong className="mt-1 block text-sm">{formatKz(minimum)}</strong></div>
                  <div className="rounded-xl bg-secondary/60 p-3"><span className="text-muted-foreground">Limite diário restante</span><strong className="mt-1 block text-sm">{formatKz(dailyRemaining)}</strong></div>
                </div>
                <div className="mt-4 space-y-3">
                  <label className="block text-sm font-semibold">Valor a levantar (Kz)
                    <input type="number" min={minimum} max={maxRequest} step="1" inputMode="numeric" value={payoutAmount} onChange={(e) => setPayoutAmount(e.target.value)} placeholder={"Entre " + minimum.toLocaleString("pt-AO") + " e " + maxRequest.toLocaleString("pt-AO")} className="mt-1.5 h-12 w-full rounded-xl border border-border bg-background px-3 text-lg font-bold outline-none focus:border-primary"/>
                  </label>
                  <p className="text-xs text-muted-foreground">Também podes levantar apenas parte do saldo. Os pedidos do mesmo dia acumulam para o limite diário.</p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <label className="text-xs font-semibold text-muted-foreground sm:col-span-1">Titular da conta<input value={accountHolder} onChange={(e)=>setAccountHolder(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-2.5 text-sm text-foreground" placeholder="Nome do titular"/></label>
                    <label className="text-xs font-semibold text-muted-foreground sm:col-span-1">Banco<input value={bankName} onChange={(e)=>setBankName(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-2.5 text-sm text-foreground" placeholder="Nome do banco"/></label>
                    <label className="text-xs font-semibold text-muted-foreground sm:col-span-1">IBAN / número de conta<input value={bankAccount} onChange={(e)=>setBankAccount(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-2.5 text-sm text-foreground" placeholder="AO06… ou conta"/></label>
                  </div>
                  <button type="button" className={primary+" w-full sm:w-auto"} disabled={busy || maxRequest < minimum} onClick={() => void requestWithdrawal()}>{busy ? "A reservar saldo…" : "Reservar saldo e criar pedido"}</button>
                  <p className="text-xs leading-5 text-muted-foreground">Os levantamentos serão processados no prazo estimado de 24 a 72 horas após a aprovação do pedido, podendo ocorrer atrasos excepcionais devidamente comunicados.</p>
                  {createdPayout && (
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
                      <div className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"/><div><p className="text-sm font-bold">Pedido registado e saldo reservado</p><p className="mt-1 text-xs text-muted-foreground">Referência: {createdPayout.id} · {formatKz(createdPayout.amount)}</p></div></div>
                      {whatsapp ? <button type="button" onClick={() => void openWithdrawalWhatsApp()} className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-3 py-2.5 text-sm font-bold text-white"><MessageCircle className="h-4 w-4"/>Copiar mensagem e abrir WhatsApp oficial</button> : <p className="mt-2 text-xs text-destructive">O WhatsApp oficial não está disponível nas configurações do site. Contacta a administração.</p>}
                      <details className="mt-2">
                        <summary className="cursor-pointer text-[11px] font-semibold text-muted-foreground">Pré-visualizar mensagem privada</summary>
                        <textarea readOnly value={withdrawalMessage} rows={9} className="mt-2 w-full rounded-lg border border-border bg-background p-2 text-[11px] text-foreground"/>
                      </details>
                      <p className="mt-2 text-[11px] leading-5 text-muted-foreground">Por segurança, o IBAN e os dados bancários não são colocados no URL do WhatsApp nem guardados na base de dados. A mensagem é copiada para colares na conversa oficial. Tens de premir Enviar; abrir o chat não confirma o envio.</p>
                    </div>
                  )}
                </div>
              </div>
              <div className={panel}>
                <div className="flex items-center gap-2"><Gift className="h-5 w-5 text-primary"/><h2 className="font-display text-lg font-black">Convidar afiliados</h2></div>
                <p className="mt-1 text-sm text-muted-foreground">Convida novos utilizadores. A pessoa convidada precisa de criar conta, pagar a adesão e ser aprovada pela equipa.</p>
                <div className="mt-3 rounded-xl bg-secondary/60 p-3"><p className="text-[11px] font-semibold text-muted-foreground">O teu link exclusivo de recrutamento</p><p className="mt-1 break-all text-xs font-medium">{recruitmentLink}</p><div className="mt-2 flex flex-wrap gap-2"><button className={outline} disabled={!data?.promotionAllowed} onClick={() => void copyText(recruitmentLink,"Link de recrutamento copiado.")}><Copy className="h-4 w-4"/>Copiar link</button><a aria-disabled={!data?.promotionAllowed} className={primary+(data?.promotionAllowed?"":" pointer-events-none opacity-50")} href={data?.promotionAllowed?"https://wa.me/?text="+encodeURIComponent("Junta-te ao Programa de Afiliados do Bazar do Bié através do meu convite: "+recruitmentLink):undefined} target="_blank" rel="noopener noreferrer"><Share2 className="h-4 w-4"/>Partilhar</a></div></div>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  <MiniMetric label="Convidados" value={String(data?.referralStats?.total ?? 0)}/>
                  <MiniMetric label="Aprovados" value={String(data?.referralStats?.approved ?? 0)}/>
                  <MiniMetric label="Activos" value={String(data?.referralStats?.active ?? 0)}/>
                </div>
                <p className="mt-3 rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs leading-5">Recebes actualmente {Number(data?.settings?.referral_reward_percent ?? 5)}% sobre as comissões elegíveis geradas pelos afiliados que convidaste, durante {Number(data?.settings?.referral_reward_months ?? 6)} meses após a primeira activação. Apenas um nível, sem recompensa por simples recrutamento.</p>
              </div>
            </section>

            <section className={panel}>
              <div className="flex items-center justify-between gap-3"><div><h2 className="font-display text-lg font-black">Produtos para promover</h2><p className="mt-1 text-xs text-muted-foreground">Links de venda existentes; a comissão só é confirmada após a entrega.</p></div><span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-bold">{(data?.availableProducts ?? []).length} produtos</span></div>
              {(data?.availableProducts ?? []).length===0 ? <p className="mt-3 rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Ainda não existem produtos autorizados pelos vendedores.</p> :
                <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {(data?.availableProducts ?? []).map((p:any)=>{
                    const img=firstImage(p);const url=img?imageUrls?.[img]:null;const commission=Number(p.price)*Number(p.affiliate_commission_percent)/100;
                    return <article key={p.id} className="flex min-w-0 gap-3 rounded-xl border border-border p-3">
                      <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-secondary">{url?<img src={url} alt={p.name} loading="lazy" className="h-full w-full object-cover"/>:<div className="grid h-full place-items-center"><Package className="h-6 w-6 text-muted-foreground"/></div>}</div>
                      <div className="min-w-0 flex-1"><p className="line-clamp-2 text-sm font-bold">{p.name}</p><p className="mt-1 text-xs text-muted-foreground">{formatKz(Number(p.price))}</p><p className="mt-1 text-xs font-bold text-emerald-700">{Number(p.affiliate_commission_percent)}% · ~{formatKz(commission)} por venda</p>
                        <div className="mt-2 flex flex-wrap gap-1.5"><button className={outline+" min-h-8 px-2 text-[11px]"} disabled={!data?.promotionAllowed} onClick={()=>void copyText(productLink(p.id),"Link do produto copiado.")}><Copy className="h-3.5 w-3.5"/>Copiar link</button><Link to="/produto/$id" params={{id:p.id}} className={outline+" min-h-8 px-2 text-[11px]"}>Ver produto</Link><button className={outline+" min-h-8 px-2 text-[11px]"} disabled={!data?.promotionAllowed} onClick={()=>void shareProduct(p)}><Share2 className="h-3.5 w-3.5"/>Partilhar</button></div>
                      </div>
                    </article>;
                  })}
                </div>}
            </section>

            <section className="grid gap-4 lg:grid-cols-2">
              <div className={panel}>
                <h2 className="font-display text-lg font-black">Histórico de comissões directas</h2>
                <p className="mt-1 text-xs text-muted-foreground">Produtos vendidos através dos teus links.</p>
                {(data?.commissions ?? []).length===0 ? <p className="mt-3 text-sm text-muted-foreground">Ainda não existem comissões atribuídas.</p> : <div className="mt-3 space-y-2">{(data?.commissions ?? []).map((row:any)=><article key={row.id} className="flex items-start justify-between gap-3 border-b border-border/70 pb-2 last:border-0"><div className="min-w-0"><p className="truncate text-sm font-semibold">{row.product_name_snapshot}</p><p className="mt-0.5 text-[11px] text-muted-foreground">{formatDateTime(row.created_at)} · {row.quantity} un. · {row.percent}% · venda {formatKz(Number(row.sales?.amount ?? row.base_amount_kz))}</p></div><div className="shrink-0 text-right"><p className="text-sm font-bold">{formatKz(Number(row.amount_kz))}</p><StatusPill status={row.status}/></div></article>)}</div>}
              </div>
              <div className={panel}>
                <h2 className="font-display text-lg font-black">Recompensas de recrutamento</h2>
                <p className="mt-1 text-xs text-muted-foreground">Calculadas apenas sobre comissões directas elegíveis e confirmadas.</p>
                <div className="mt-3 grid grid-cols-3 gap-2"><MiniMetric label="Disponível" value={formatKz(rewardAvailable)}/><MiniMetric label="Reservado" value={formatKz(data?.totals?.requested ? Math.max(0,Number(data.totals.requested)-directAvailable) : 0)}/><MiniMetric label="Pago" value={formatKz(data?.totals?.rewardPaid ?? 0)}/></div>
                {(data?.recruitmentRewards ?? []).length===0 ? <p className="mt-3 text-sm text-muted-foreground">Ainda não existem recompensas geradas por recrutamento.</p> : <div className="mt-3 space-y-2">{(data?.recruitmentRewards ?? []).map((row:any)=><article key={row.id} className="flex items-start justify-between gap-3 border-b border-border/70 pb-2 last:border-0"><div><p className="text-sm font-semibold">{Number(row.percent)}% de comissão elegível</p><p className="text-[11px] text-muted-foreground">{formatDateTime(row.created_at)}</p></div><div className="text-right"><p className="text-sm font-bold">{formatKz(Number(row.reward_amount_kz))}</p><StatusPill status={row.status}/></div></article>)}</div>}
              </div>
            </section>

            <section className={panel}>
              <h2 className="font-display text-lg font-black">Pedidos de levantamento</h2>
              {(data?.payouts ?? []).length===0 ? <p className="mt-3 text-sm text-muted-foreground">Ainda não existem pedidos de levantamento.</p> : <div className="mt-3 space-y-2">{(data?.payouts ?? []).map((row:any)=><article key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3"><div><p className="text-sm font-bold">{formatKz(Number(row.amount_kz))}</p><p className="text-[11px] text-muted-foreground">{formatDateTime(row.requested_at)} · #{row.id.slice(0,8)}</p>{row.admin_note && <p className="mt-1 text-xs text-muted-foreground">Nota: {row.admin_note}</p>}</div><StatusPill status={row.status}/>{(data?.payoutStatusHistory??[]).filter((event:any)=>event.payout_request_id===row.id).length>0&&<div className="mt-2 w-full border-t border-border/70 pt-2">{(data?.payoutStatusHistory??[]).filter((event:any)=>event.payout_request_id===row.id).map((event:any)=><p key={event.id} className="mt-1 text-[10px] text-muted-foreground">{formatDateTime(event.changed_at)} · {statusLabels[event.new_status]||event.new_status}{event.note?" · "+event.note:""}</p>)}</div>}</article>)}</div>}
            </section>

            <section className={panel}>
              <details>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-display text-lg font-black"><span className="flex items-center gap-2"><BookOpen className="h-5 w-5 text-primary"/>Regras e ajuda do programa</span><ChevronDown className="h-4 w-4 text-muted-foreground"/></summary>
                <div className="mt-3 space-y-2 text-sm leading-6 text-muted-foreground">
                  <p>Os links de produtos identificam o afiliado e mantêm a atribuição por 30 dias no mesmo dispositivo.</p>
                  <p>A comissão é calculada pela percentagem definida pelo vendedor e só fica disponível após a entrega confirmada. Vendas canceladas ou revertidas não geram comissão válida.</p>
                  <p>O levantamento mínimo actual é {formatKz(minimum)} e o limite diário é {formatKz(dailyLimit)}. Os limites podem ser alterados pela administração.</p>
                  <p>O prazo estimado de processamento é de 24 a 72 horas após aprovação do pedido, podendo ocorrer atrasos excepcionais devidamente comunicados.</p>
                  <p>Os dados bancários são enviados por WhatsApp à equipa. Não são guardados no painel do afiliado nem na base de dados do Bazar.</p>
                  <p>O recrutamento tem apenas um nível. A recompensa inicial é de {Number(data?.settings?.referral_reward_percent ?? 5)}% sobre comissões elegíveis geradas pelo afiliado recrutado durante {Number(data?.settings?.referral_reward_months ?? 6)} meses. Não existe recompensa por simples inscrição.</p>
                  <p>Contas podem ser suspensas em caso de fraude ou incumprimento. Os registos e as comissões legítimas permanecem preservados para análise.</p>
                </div>
              </details>
            </section>
          </>
        )}
      </div>
    </main>
  );
}

function AffiliateSubscriptionCheckout({ user, subscriptionStatus, whatsapp }: { user: any; subscriptionStatus?: string | undefined; whatsapp?: string | undefined }) {
  const [selected, setSelected] = useState("1");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const submitRequest = useServerFn(submitAffiliateSubscriptionRequest);
  const base = 999;
  const plans = [
    { months: 1, discount: 0, label: "Mensal" },
    { months: 3, discount: 5, label: "Trimestral" },
    { months: 6, discount: 11, label: "Semestral" },
    { months: 12, discount: 17, label: "Anual" },
  ];
  const plan = plans.find(p => String(p.months) === selected) ?? plans[0]!;
  const total = Math.round(base * plan.months * (1 - plan.discount / 100));
  const fullName = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.user_metadata?.nome || user?.email || "Nome não identificado";
  const message = [
    "PEDIDO DE ADESÃO — BAZAR DO BIÉ | PROGRAMA DE AFILIADOS", "",
    "Nome: " + fullName, "Plano: " + plan.label + " (" + plan.months + " mês(es))",
    "Preço base: 999 Kz/mês", "Desconto: " + plan.discount + "%",
    "Total a pagar: " + total.toLocaleString("pt-AO") + " Kz", "",
    "Pagamento por referência:", "Entidade: 10116 (EDES)", "Referência: 926892288", "",
    "Segue em anexo o comprovativo de pagamento. Solicito a verificação e activação da minha adesão."
  ].join("\n");
  const whatsappLink = whatsapp ? "https://wa.me/" + whatsapp + "?text=" + encodeURIComponent(message) : "";
  return (
    <section className={panel+" space-y-5"}>
      <div className="grid h-11 w-11 place-items-center rounded-2xl bg-primary/10 text-primary"><Users className="h-6 w-6"/></div>
      <div><h2 className="font-display text-xl font-black">Adere ao Programa de Afiliados</h2><p className="mt-1 text-sm text-muted-foreground">Escolhe o período, paga por referência e envia o comprovativo pelo WhatsApp. A aprovação é manual.</p></div>
      <div className="grid gap-3 sm:grid-cols-2">{plans.map(p=>{const amount=Math.round(base*p.months*(1-p.discount/100));return <button key={p.months} type="button" onClick={()=>setSelected(String(p.months))} className={"rounded-xl border p-4 text-left "+(selected===String(p.months)?"border-primary bg-primary/5":"border-border")}><div className="flex justify-between gap-2"><strong>{p.label}</strong>{p.discount>0&&<span className="rounded-full bg-emerald-500/10 px-2 py-1 text-xs font-bold text-emerald-700">-{p.discount}%</span>}</div><p className="mt-2 text-2xl font-black">{amount.toLocaleString("pt-AO")} Kz</p><p className="text-xs text-muted-foreground">{p.months} {p.months===1?"mês":"meses"}</p></button>})}</div>
      <div className="rounded-xl border border-border p-4 text-sm"><h3 className="font-bold">Pagamento por referência</h3><p className="mt-2 flex justify-between gap-3"><span>Entidade</span><strong>10116 — EDES</strong></p><p className="mt-1 flex justify-between gap-3"><span>Referência</span><strong>926892288</strong></p><p className="mt-1 flex justify-between gap-3"><span>Valor</span><strong>{total.toLocaleString("pt-AO")} Kz</strong></p></div>
      {whatsappLink ? <a href={whatsappLink} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-3 font-bold text-white"><MessageCircle className="h-4 w-4"/>Enviar comprovativo pelo WhatsApp</a> : <p className="rounded-xl bg-amber-500/10 p-3 text-xs text-amber-800">O WhatsApp oficial ainda não está configurado nas definições do Bazar.</p>}
      {subscriptionStatus==="pending"&&<p className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-800">O teu pedido já está registado e aguarda verificação da equipa.</p>}
      {subscriptionStatus==="expired"&&<p className="rounded-xl bg-amber-500/10 p-3 text-sm text-amber-800">A adesão anterior expirou. Escolhe um plano para renovar.</p>}
      {subscriptionStatus==="suspended"&&<p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">A conta está suspensa. Contacta a administração.</p>}
      <button type="button" disabled={busy||submitted||subscriptionStatus==="pending"} onClick={async()=>{setBusy(true);try{await submitRequest({data:{months:plan.months as 1|3|6|12,discountPercent:plan.discount,amountKz:total}});setSubmitted(true);toast.success("Pedido registado para verificação administrativa.");}catch(error){toast.error(error instanceof Error?error.message:"Não foi possível registar o pedido.");}finally{setBusy(false);}}} className={outline+" w-full"}>{busy?"A registar…":submitted||subscriptionStatus==="pending"?"Pedido registado — aguarda aprovação":"Já enviei o comprovativo — solicitar adesão"}</button>
      <p className="text-xs leading-5 text-muted-foreground">O comprovativo é enviado directamente no WhatsApp. A base de dados guarda apenas o pedido e o estado de aprovação.</p>
    </section>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return <article className="rounded-xl border border-border bg-card p-3.5"><span className="text-primary">{icon}</span><p className="mt-2 text-[11px] font-semibold text-muted-foreground">{label}</p><p className="mt-1 break-words font-display text-lg font-black">{value}</p></article>;
}
function MiniMetric({label,value}:{label:string;value:string}){return <div className="rounded-xl bg-secondary/60 p-2.5"><p className="text-[10px] font-semibold text-muted-foreground">{label}</p><p className="mt-1 text-xs font-black">{value}</p></div>}
