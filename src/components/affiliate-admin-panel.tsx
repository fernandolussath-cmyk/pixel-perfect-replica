import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { CheckCircle2, Clock3, XCircle, Copy, Building2, Link2 } from "lucide-react";
import { toast } from "sonner";
import { formatDateTime, formatKz } from "@/lib/format";
import { getAdminAffiliatePayoutRequests, getPlatformAffiliateCampaign, reviewAffiliatePayout, getAdminAffiliateSubscriptionRequests, reviewAffiliateSubscriptionRequest } from "@/lib/affiliate.functions";

const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-50";
const primary = button + " bg-primary text-primary-foreground";
const outline = button + " border border-border bg-background";

export function AffiliateAdminPanel() {
  const qc = useQueryClient();
  const [busyId, setBusyId] = useState("");
  const [approvedPlanMonths, setApprovedPlanMonths] = useState<Record<string,number>>({});
  const getRequests = useServerFn(getAdminAffiliatePayoutRequests);
  const getPlatformCampaign = useServerFn(getPlatformAffiliateCampaign);
  const platform = useQuery({
    queryKey: ["admin-platform-affiliate-campaign"],
    queryFn: () => getPlatformCampaign(),
    refetchInterval: 30000,
  });
  const review = useServerFn(reviewAffiliatePayout);
  const getSubscriptions = useServerFn(getAdminAffiliateSubscriptionRequests);
  const reviewSubscription = useServerFn(reviewAffiliateSubscriptionRequest);
  const subscriptionQuery = useQuery({ queryKey: ["admin-affiliate-subscription-requests"], queryFn: () => getSubscriptions(), refetchInterval: 15000 });
  const query = useQuery({
    queryKey: ["admin-affiliate-payout-requests"],
    queryFn: () => getRequests(),
    refetchInterval: 30000,
  });

  async function decideSubscription(id: string, decision: "approved" | "rejected", planMonths?: number) {
    const note = window.prompt(decision === "rejected" ? "Motivo da rejeição da adesão:" : "Observação da aprovação (opcional):", "") ?? "";
    if (decision === "rejected" && !note.trim()) { toast.error("Indica o motivo da rejeição."); return; }
    setBusyId(id);
    try {
      await reviewSubscription({ data: { requestId: id, decision, ...(planMonths ? { approvedMonths: planMonths as 1|3|6|12 } : {}), adminNote: note } });
      await qc.invalidateQueries({ queryKey: ["admin-affiliate-subscription-requests"] });
      toast.success(decision === "approved" ? "Adesão aprovada e conta de afiliado criada." : "Pedido de adesão rejeitado.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível rever o pedido."); }
    finally { setBusyId(""); }
  }

  async function decide(id: string, decision: "pago" | "rejeitado") {
    const note = window.prompt(
      decision === "rejeitado" ? "Motivo da rejeição do levantamento:" : "Referência ou observação do pagamento (opcional):",
      "",
    ) ?? "";
    if (decision === "rejeitado" && !note.trim()) {
      toast.error("Indica o motivo da rejeição.");
      return;
    }
    setBusyId(id);
    try {
      await review({ data: { requestId: id, decision, adminNote: note } });
      await qc.invalidateQueries({ queryKey: ["admin-affiliate-payout-requests"] });
      toast.success(decision === "pago" ? "Levantamento marcado como pago." : "Levantamento rejeitado; o saldo foi devolvido ao afiliado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível rever o levantamento.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div>
        <h1 className="font-display text-2xl font-black">Programa de afiliados</h1>
        <p className="mt-1 text-sm text-muted-foreground">Analisa os pedidos de levantamento. Uma comissão só fica disponível depois de a entrega ser confirmada pelo Bazar Express.</p>
      </div>
      <section className="space-y-4 rounded-2xl border border-primary/25 bg-primary/5 p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Building2 className="h-5 w-5"/></span>
          <div>
            <h2 className="font-display text-xl font-black">Afiliado institucional · Bazar do Bié</h2>
            <p className="mt-1 text-sm text-muted-foreground">Estes links atribuem as vendas ao Bazar do Bié, e não à conta pessoal de um colaborador. Usa-os nas campanhas oficiais da plataforma.</p>
          </div>
        </div>
        {platform.isLoading ? <p className="text-sm text-muted-foreground">A carregar campanha institucional…</p> : platform.isError ? (
          <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">Não foi possível carregar a campanha institucional. Confirma se a migração do afiliado institucional já foi aplicada.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
              <div><p className="text-xs font-bold uppercase text-muted-foreground">Código oficial</p><p className="font-mono text-xl font-black">{platform.data?.affiliate.code}</p><p className="text-xs text-muted-foreground">{platform.data?.clicks ?? 0} cliques únicos</p></div>
              <div className="grid grid-cols-2 gap-2 text-right text-sm">
                <div><p className="text-xs text-muted-foreground">A aguardar entrega</p><strong>{formatKz(platform.data?.totals.pending ?? 0)}</strong></div>
                <div><p className="text-xs text-muted-foreground">Disponível</p><strong>{formatKz(platform.data?.totals.available ?? 0)}</strong></div>
                <div><p className="text-xs text-muted-foreground">Solicitada</p><strong>{formatKz(platform.data?.totals.requested ?? 0)}</strong></div>
                <div><p className="text-xs text-muted-foreground">Paga</p><strong>{formatKz(platform.data?.totals.paid ?? 0)}</strong></div>
              </div>
            </div>
            <div>
              <h3 className="font-bold">Produtos elegíveis para campanhas</h3>
              {(platform.data?.products ?? []).length ? (
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {(platform.data?.products ?? []).map((product: any) => (
                    <article key={product.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3">
                      <div className="min-w-0"><p className="truncate font-semibold">{product.name}</p><p className="text-xs text-muted-foreground">{formatKz(Number(product.price))} · {Number(product.affiliate_commission_percent)}% de comissão</p></div>
                      <button type="button" className={outline} onClick={async () => {
                        const url = window.location.origin + "/produto/" + product.id + "?ref=" + encodeURIComponent(platform.data!.affiliate.code);
                        try { await navigator.clipboard.writeText(url); toast.success("Link institucional copiado."); }
                        catch { toast.error("Não foi possível copiar o link."); }
                      }}><Copy className="h-4 w-4"/>Copiar link</button>
                    </article>
                  ))}
                </div>
              ) : <p className="mt-2 text-sm text-muted-foreground">Ainda não existem produtos autorizados pelos vendedores.</p>}
            </div>
            <p className="flex items-center gap-2 text-xs text-muted-foreground"><Link2 className="h-3.5 w-3.5"/>Comissões institucionais são registadas separadamente das comissões dos afiliados individuais.</p>
          </>
        )}
      </section>
      <section className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <div><h2 className="font-display text-xl font-black">Pedidos de adesão</h2><p className="text-sm text-muted-foreground">Confirma os pagamentos enviados pelo WhatsApp e aprova ou rejeita os pedidos.</p></div>
          {subscriptionQuery.data?.filter((r:any)=>r.status==="pending").length ? <span className="rounded-full bg-amber-500/10 px-3 py-1 text-sm font-bold text-amber-700">{subscriptionQuery.data.filter((r:any)=>r.status==="pending").length} pendente(s)</span>:null}
        </div>
        {subscriptionQuery.isLoading ? <p className="text-sm text-muted-foreground">A carregar pedidos de adesão…</p> : subscriptionQuery.isError ? <p className="rounded-xl border border-destructive/30 p-3 text-sm text-destructive">Não foi possível carregar pedidos de adesão. <button className="underline" onClick={()=>void subscriptionQuery.refetch()}>Tentar novamente</button></p> : !(subscriptionQuery.data??[]).length ? <p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Ainda não existem pedidos de adesão.</p> : <div className="space-y-3">
          {(subscriptionQuery.data??[]).map((r:any)=><article key={r.id} className="space-y-3 rounded-xl border border-border p-4">
            <div className="flex flex-wrap justify-between gap-2"><div><p className="font-bold">{r.full_name}</p><p className="text-xs text-muted-foreground">{r.phone || "Sem telefone registado"} · {formatDateTime(r.created_at)}</p></div><span className={"rounded-full px-3 py-1 text-xs font-bold "+(r.status==="pending"?"bg-amber-500/10 text-amber-700":r.status==="approved"?"bg-emerald-500/10 text-emerald-700":"bg-destructive/10 text-destructive")}>{r.status==="pending"?"Pendente":r.status==="approved"?"Aprovado":"Rejeitado"}</span></div>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3"><div className="rounded-lg bg-muted/50 p-2"><p className="text-xs text-muted-foreground">Plano solicitado</p><strong>{r.months===1?"Mensal":r.months===3?"Trimestral":r.months===6?"Semestral":"Anual"} · {r.months} meses</strong></div><div className="rounded-lg bg-muted/50 p-2"><p className="text-xs text-muted-foreground">Desconto</p><strong>{r.discount_percent}%</strong></div><div className="rounded-lg bg-muted/50 p-2"><p className="text-xs text-muted-foreground">Valor declarado</p><strong>{formatKz(Number(r.amount_kz))}</strong></div></div>
            {r.admin_note && <p className="text-sm text-muted-foreground">Nota: {r.admin_note}</p>}
            {r.status==="pending" && <div className="space-y-3"><p className="text-sm font-semibold">Escolhe o plano que será activado após verificares o comprovativo:</p><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[{months:1,label:"Mensal",price:999},{months:3,label:"Trimestral",price:2847},{months:6,label:"Semestral",price:5335},{months:12,label:"Anual",price:9950}].map(p=><button type="button" key={p.months} onClick={()=>setApprovedPlanMonths(prev=>({...prev,[r.id]:p.months}))} className={"rounded-xl border p-3 text-left text-sm "+((approvedPlanMonths[r.id]??r.months)===p.months?"border-primary bg-primary/5":"border-border")}><strong>{p.label}</strong><p className="mt-1">{formatKz(p.price)}</p></button>)}</div><div className="grid grid-cols-2 gap-2"><button type="button" disabled={busyId===r.id} onClick={()=>void decideSubscription(r.id,"approved",approvedPlanMonths[r.id]??r.months)} className={primary}><CheckCircle2 className="h-4 w-4"/>Aprovar plano escolhido</button><button type="button" disabled={busyId===r.id} onClick={()=>void decideSubscription(r.id,"rejected")} className={outline+" text-destructive"}><XCircle className="h-4 w-4"/>Rejeitar pedido</button></div></div>}
          </article>)}
        </div>}
      </section>
      {query.isLoading ? <p className="text-sm text-muted-foreground">A carregar levantamentos…</p> : query.isError ? (
        <div className="rounded-xl border border-destructive/30 p-3 text-sm text-destructive">
          Não foi possível carregar os levantamentos.
          <button type="button" className="ml-2 underline" onClick={() => void query.refetch()}>Tentar novamente</button>
        </div>
      ) : !(query.data ?? []).length ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Ainda não existem pedidos de levantamento.</p>
      ) : (
        <div className="space-y-3">
          {(query.data ?? []).map((row: any) => (
            <article key={row.id} className="space-y-3 rounded-xl border border-border p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold">{row.affiliate_name}</p>
                  <p className="text-xs text-muted-foreground">Código {row.affiliate_code} · {row.affiliate_phone || "Sem telefone registado"}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(row.requested_at)}</p>
                </div>
                <span className={"rounded-full px-3 py-1 text-xs font-bold " + (row.status === "em_analise" ? "bg-amber-500/10 text-amber-700" : row.status === "pago" ? "bg-emerald-500/10 text-emerald-700" : "bg-destructive/10 text-destructive")}>{row.status === "em_analise" ? "Em análise" : row.status === "pago" ? "Pago" : "Rejeitado"}</span>
              </div>
              <p className="font-display text-2xl font-black text-primary">{formatKz(Number(row.amount_kz))}</p>
              {row.note && <p className="text-sm text-muted-foreground">{row.note}</p>}
              {row.admin_note && <p className="text-sm text-muted-foreground">Nota: {row.admin_note}</p>}
              {row.status === "em_analise" && (
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" disabled={busyId === row.id} onClick={() => void decide(row.id, "pago")} className={primary}><CheckCircle2 className="h-4 w-4"/>Marcar pago</button>
                  <button type="button" disabled={busyId === row.id} onClick={() => void decide(row.id, "rejeitado")} className={outline + " text-destructive"}><XCircle className="h-4 w-4"/>Rejeitar</button>
                </div>
              )}
              {row.status === "em_analise" && <p className="flex items-center gap-1 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5"/>Aguarda validação manual do comprovativo ou pagamento.</p>}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
