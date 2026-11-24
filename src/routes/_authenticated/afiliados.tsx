import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Copy, Link2, Package, ShoppingBag, Wallet, Users, BadgeCheck } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/hooks/use-session";
import { formatDateTime, formatKz } from "@/lib/format";
import { activateAffiliate, getAffiliateDashboard, requestAffiliatePayout, submitAffiliateSubscriptionRequest } from "@/lib/affiliate.functions";

export const Route = createFileRoute("/_authenticated/afiliados")({
  head: () => ({ meta: [{ title: "Programa de afiliados — Bazar do Bié" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: AffiliatePage,
});

const primary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50";
const outline = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold disabled:opacity-50";

function AffiliatePage() {
  const { user } = useSession();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const getDashboard = useServerFn(getAffiliateDashboard);
  const activate = useServerFn(activateAffiliate);
  const requestPayout = useServerFn(requestAffiliatePayout);
  const query = useQuery({
    queryKey: ["affiliate-dashboard", user?.id],
    enabled: !!user,
    queryFn: () => getDashboard(),
    staleTime: 15000,
  });
  const data = query.data;
  const affiliate = data?.affiliate;

  async function activateAccount() {
    setBusy(true);
    try {
      await activate();
      await qc.invalidateQueries({ queryKey: ["affiliate-dashboard", user?.id] });
      toast.success("A tua conta de afiliado foi activada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível activar a conta.");
    } finally {
      setBusy(false);
    }
  }

  async function copyLink(productId: string, productName: string) {
    if (!affiliate) return;
    const url = window.location.origin + "/produto/" + productId + "?ref=" + encodeURIComponent(affiliate.code);
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link de afiliado copiado: " + productName);
    } catch {
      toast.error("Não foi possível copiar o link. Tenta novamente no navegador.");
    }
  }

  async function withdraw() {
    if (!data?.totals.available || data.totals.available <= 0) return;
    setBusy(true);
    try {
      await requestPayout();
      await qc.invalidateQueries({ queryKey: ["affiliate-dashboard", user?.id] });
      toast.success("Pedido de levantamento enviado para análise.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível solicitar o levantamento.");
    } finally {
      setBusy(false);
    }
  }

  const statusLabel: Record<string, string> = {
    aguarda_entrega: "A aguardar entrega",
    disponivel: "Disponível",
    solicitada: "Levantamento solicitado",
    paga: "Paga",
    anulada: "Anulada",
  };

  return (
    <main className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4">
          <div>
            <Link to="/" className="text-sm font-semibold text-primary">← Voltar ao Bazar do Bié</Link>
            <p className="mt-1 font-display text-xl font-black">Programa de afiliados</p>
          </div>
          <Link to="/painel" className={outline}>Meu painel</Link>
        </div>
      </header>
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
        <section className="rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card p-5 sm:p-7">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Partilha. Gera vendas. Recebe comissões.</p>
          <h1 className="mt-2 font-display text-2xl font-black sm:text-3xl">Transforma recomendações em rendimento.</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Escolhe produtos autorizados pelos vendedores, partilha o teu link e acompanha as vendas atribuídas. A comissão só fica disponível depois da entrega ser confirmada.</p>
        </section>

        {query.isLoading ? <div className="rounded-2xl border border-border p-6 text-sm text-muted-foreground">A carregar a tua área de afiliado…</div> : query.isError ? (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
            Não foi possível carregar o programa de afiliados.
            <button type="button" className="ml-2 underline" onClick={() => void query.refetch()}>Tentar novamente</button>
          </div>
        ) : !affiliate ? (
          <AffiliateSubscriptionCheckout user={user} subscriptionStatus={data?.subscriptionRequestStatus} />
        ) : (
          <>
            <section className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-muted-foreground">O teu código de afiliado</p>
                <p className="mt-1 font-mono text-2xl font-black tracking-wider">{affiliate.code}</p>
                <p className="mt-1 text-xs text-muted-foreground">Partilha o link individual de cada produto elegível. A atribuição é válida por 30 dias neste dispositivo.</p>
              </div>
              <span className="inline-flex items-center gap-2 self-start rounded-full bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-700"><BadgeCheck className="h-4 w-4"/>Conta activa</span>
            </section>

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Stat icon={<Link2 className="h-5 w-5"/>} label="Cliques únicos registados" value={String(data?.clicks ?? 0)}/>
              <Stat icon={<Wallet className="h-5 w-5"/>} label="Saldo disponível" value={formatKz(data?.totals.available ?? 0)}/>
              <Stat icon={<ShoppingBag className="h-5 w-5"/>} label="A aguardar entrega" value={formatKz(data?.totals.pending ?? 0)}/>
              <Stat icon={<Package className="h-5 w-5"/>} label="Total pago" value={formatKz(data?.totals.paid ?? 0)}/>
            </div>

            <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-black">Produtos disponíveis para promover</h2>
                  <p className="mt-1 text-sm text-muted-foreground">Os vendedores definem os produtos e a comissão oferecida.</p>
                </div>
                <button type="button" onClick={() => void withdraw()} disabled={busy || (data?.totals.available ?? 0) <= 0} className={primary}><Wallet className="h-4 w-4"/>Solicitar levantamento</button>
              </div>
              {(data?.availableProducts ?? []).length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Ainda não existem produtos elegíveis para promoção.</p>
              ) : (
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {(data?.availableProducts ?? []).map((product: any) => (
                    <article key={product.id} className="rounded-xl border border-border p-4">
                      <p className="font-bold">{product.name}</p>
                      <p className="mt-1 text-sm text-muted-foreground">{formatKz(Number(product.price))}</p>
                      <p className="mt-2 text-sm font-bold text-emerald-700">{Number(product.affiliate_commission_percent)}% de comissão</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button type="button" onClick={() => void copyLink(product.id, product.name)} className={primary}><Copy className="h-4 w-4"/>Copiar link</button>
                        <Link to="/produto/$id" params={{ id: product.id }} className={outline}>Ver produto</Link>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
              <h2 className="font-display text-xl font-black">Histórico de comissões</h2>
              {(data?.commissions ?? []).length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Ainda não existem comissões atribuídas à tua conta.</p> : (
                <div className="mt-3 space-y-2">
                  {(data?.commissions ?? []).map((row: any) => (
                    <article key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
                      <div><p className="font-semibold">{row.product_name_snapshot}</p><p className="text-xs text-muted-foreground">{formatDateTime(row.created_at)} · {row.quantity} unidade(s) · {row.percent}%</p></div>
                      <div className="text-right"><p className="font-bold">{formatKz(Number(row.amount_kz))}</p><p className="text-xs text-muted-foreground">{statusLabel[row.status] || row.status}</p></div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
              <h2 className="font-display text-xl font-black">Pedidos de levantamento</h2>
              {(data?.payouts ?? []).length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Ainda não solicitaste levantamentos.</p> : (
                <div className="mt-3 space-y-2">
                  {(data?.payouts ?? []).map((row: any) => (
                    <article key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
                      <div><p className="font-semibold">{formatKz(Number(row.amount_kz))}</p><p className="text-xs text-muted-foreground">{formatDateTime(row.requested_at)}</p></div>
                      <span className="text-xs font-bold">{row.status === "em_analise" ? "Em análise" : row.status === "pago" ? "Pago" : "Rejeitado"}</span>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}

function AffiliateSubscriptionCheckout({ user, subscriptionStatus }: { user: any; subscriptionStatus?: string }) {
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
  const plan = plans.find(p => String(p.months) === selected) ?? plans[0];
  const total = Math.round(base * plan.months * (1 - plan.discount / 100));
  const fullName = user?.user_metadata?.full_name || user?.user_metadata?.name || user?.user_metadata?.nome || user?.email || "Nome não identificado";
  const message = [
    "PEDIDO DE ADESÃO — BAZAR DO BIÉ | PROGRAMA DE AFILIADOS",
    "",
    "Nome: " + fullName,
    "Plano: " + plan.label + " (" + plan.months + " mês(es))",
    "Preço base: 999 Kz/mês",
    "Desconto: " + plan.discount + "%",
    "Total a pagar: " + total.toLocaleString("pt-AO") + " Kz",
    "",
    "Pagamento por referência:",
    "Entidade: 10116 (EDES)",
    "Referência: 926892288",
    "",
    "Segue em anexo o comprovativo de pagamento. Solicito a verificação e activação da minha adesão."
  ].join("\n");
  const whatsapp = "https://wa.me/244931243054?text=" + encodeURIComponent(message);
  return (
    <section className="rounded-2xl border border-border bg-card p-5 sm:p-7 space-y-5">
      <div className="grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary"><Users className="h-6 w-6"/></div>
      <h2 className="font-display text-xl font-black">Adere ao Programa de Afiliados</h2>
      <p className="text-sm leading-6 text-muted-foreground">A adesão é paga. Escolhe o período, realiza o pagamento por referência e envia o comprovativo directamente pelo WhatsApp para a equipa confirmar. Não armazenamos comprovativos na plataforma.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {plans.map(p => {
          const amount = Math.round(base * p.months * (1-p.discount/100));
          return (
            <button key={p.months} type="button" onClick={() => setSelected(String(p.months))} className={"rounded-2xl border p-4 text-left transition " + (selected === String(p.months) ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border")}>
              <div className="flex items-start justify-between gap-2"><span className="font-bold">{p.label}</span>{p.discount>0 && <span className="rounded-full bg-emerald-500/10 px-2 py-1 text-xs font-bold text-emerald-700">-{p.discount}%</span>}</div>
              <p className="mt-2 text-2xl font-black">{amount.toLocaleString("pt-AO")} Kz</p>
              <p className="text-xs text-muted-foreground">{p.months} {p.months===1?"mês":"meses"} · {p.discount ? "desconto aplicado" : "sem desconto"}</p>
            </button>
          );
        })}
      </div>
      <div className="rounded-xl border border-border p-4 space-y-2">
        <h3 className="font-bold">Dados para pagamento por referência</h3>
        <div className="flex justify-between gap-3 text-sm"><span>Entidade</span><strong>10116 — EDES</strong></div>
        <div className="flex justify-between gap-3 text-sm"><span>Referência</span><strong>926892288</strong></div>
        <div className="flex justify-between gap-3 text-sm"><span>Valor do plano</span><strong>{total.toLocaleString("pt-AO")} Kz</strong></div>
        <p className="text-xs text-muted-foreground">Após pagar, usa o botão abaixo e envia o comprovativo na conversa.</p>
      </div>
      <a href={whatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-3 font-bold text-white">Enviar comprovativo pelo WhatsApp</a>
      {subscriptionStatus === "pending" && <p className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-700">O teu pedido já está registado e aguarda a confirmação do pagamento pela equipa administrativa.</p>}
      {subscriptionStatus === "expired" && <p className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-sm text-amber-700">A tua adesão anterior expirou. Escolhe um novo plano e solicita a renovação.</p>}
      {subscriptionStatus === "suspended" && <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">A tua conta de afiliado está suspensa. Contacta a administração antes de efectuar um novo pagamento.</p>}
      <button type="button" disabled={busy || submitted || subscriptionStatus === "pending"} onClick={async () => {
        setBusy(true);
        try {
          await submitRequest({ data: { months: plan.months as 1|3|6|12, discountPercent: plan.discount, amountKz: total } });
          setSubmitted(true);
          toast.success("Pedido de adesão enviado à administração para verificação.");
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "Não foi possível registar o pedido.");
        } finally { setBusy(false); }
      }} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-primary px-4 py-3 font-bold text-primary disabled:opacity-50">{busy ? "A registar pedido…" : (submitted || subscriptionStatus === "pending") ? "Pedido registado — aguarda aprovação" : "Já enviei o comprovativo — solicitar adesão"}</button>
      <p className="text-xs leading-5 text-muted-foreground">Ao clicar no botão acima, o pedido fica registado no painel administrativo. A equipa confirma o pagamento e aprova ou rejeita a adesão. A aprovação não é automática.</p>
    </section>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <article className="rounded-2xl border border-border bg-card p-4">
      <span className="text-primary">{icon}</span>
      <p className="mt-3 text-xs font-semibold text-muted-foreground">{label}</p>
      <p className="mt-1 break-words font-display text-xl font-black">{value}</p>
    </article>
  );
}
