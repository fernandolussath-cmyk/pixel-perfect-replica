import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Bike, CarFront, CheckCircle2, Loader2, LogOut, Package, ShoppingBag, Store, Users } from "lucide-react";
import { toast } from "sonner";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { useSession } from "@/hooks/use-session";
import { supabase } from "@/integrations/supabase/client";
import { getMyAccountOverview } from "@/lib/account.functions";
import { activateMySellerProfile, getMyBuyerOrders } from "@/lib/seller.functions";
import { formatKz } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/conta")({
  head: () => ({ meta: [{ title: "A minha conta — Bazar do Bié" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: PersonalAccountPage,
});

const inputClass = "h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary";
const cardClass = "rounded-2xl border border-border bg-card p-4 sm:p-5";

function PersonalAccountPage() {
  const { user, loading } = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const loadOverview = useServerFn(getMyAccountOverview);
  const activateSeller = useServerFn(activateMySellerProfile);
  const loadBuyerOrders = useServerFn(getMyBuyerOrders);
  const [sellerFormOpen, setSellerFormOpen] = useState(false);
  const [sellerBusy, setSellerBusy] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [sellerForm, setSellerForm] = useState({
    fullName: "", storeName: "", phone: "", province: "Bié", municipality: "Kuito", address: "",
  });

  const buyerOrders = useQuery({
    queryKey: ["my-buyer-orders", user?.id],
    enabled: !!user,
    queryFn: () => loadBuyerOrders(),
    staleTime: 15000,
  });

  const overview = useQuery({
    queryKey: ["my-account-overview", user?.id],
    enabled: !!user,
    queryFn: () => loadOverview(),
    staleTime: 15000,
  });

  useEffect(() => {
    if (!user || !overview.data) return;
    const metadata = user.user_metadata ?? {};
    setSellerForm((current) => ({
      ...current,
      fullName: current.fullName || overview.data.profile?.full_name || String(metadata["full_name"] ?? ""),
      phone: current.phone || overview.data.profile?.phone || String(metadata["phone"] ?? ""),
      province: String(metadata["province"] ?? current.province),
      municipality: overview.data.profile?.municipality || String(metadata["municipality"] ?? current.municipality),
      address: overview.data.profile?.address || String(metadata["address"] ?? current.address),
    }));
  }, [user?.id, overview.data]);

  async function submitSellerActivation(event: FormEvent) {
    event.preventDefault();
    setSellerBusy(true);
    try {
      await activateSeller({ data: sellerForm });
      await queryClient.invalidateQueries({ queryKey: ["my-account-overview", user?.id] });
      toast.success("Perfil de vendedor activado.");
      navigate({ to: "/painel" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível activar o perfil de vendedor.");
    } finally {
      setSellerBusy(false);
    }
  }

  async function signOut() {
    setSigningOut(true);
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error("Não foi possível terminar a sessão.");
      setSigningOut(false);
      return;
    }
    navigate({ to: "/auth" });
  }

  const data = overview.data;
  const profileName = data?.profile?.full_name || String(user?.user_metadata?.["full_name"] ?? "") || user?.email || "Utilizador";
  const sellerConfigured = Boolean(data?.seller?.configured);
  const sellerBlocked = Boolean(data?.seller && data.seller.account_status !== "ativa");

  if (loading || overview.isLoading) {
    return <><SiteHeader showSearch={false}/><main className="mx-auto grid min-h-[55vh] max-w-5xl place-items-center px-4"><Loader2 className="h-8 w-8 animate-spin text-primary"/></main><SiteFooter/></>;
  }

  if (overview.isError) {
    return <><SiteHeader showSearch={false}/><main className="mx-auto max-w-5xl px-4 py-10"><section className={cardClass}><h1 className="font-display text-xl font-black">Não foi possível carregar a tua conta</h1><p className="mt-2 text-sm text-muted-foreground">{overview.error instanceof Error ? overview.error.message : "Verifica a ligação e tenta novamente."}</p><button onClick={() => void overview.refetch()} className="mt-4 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground">Tentar novamente</button></section></main><SiteFooter/></>;
  }

  return (
    <>
      <SiteHeader showSearch={false}/>
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:py-9">
        <section className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Área pessoal</p>
            <h1 className="mt-1 font-display text-2xl font-black sm:text-3xl">A minha conta</h1>
            <p className="mt-1 text-sm text-muted-foreground">Bem-vindo, {profileName}. Gere a tua conta e os serviços que utilizas no Bazar do Bié.</p>
            <p className="mt-1 text-xs text-muted-foreground">{user?.email}</p>
          </div>
          <button type="button" onClick={() => void signOut()} disabled={signingOut} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-semibold disabled:opacity-50">
            <LogOut className="h-4 w-4"/>{signingOut ? "A sair…" : "Terminar sessão"}
          </button>
        </section>

        <section className={cardClass}>
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary"><ShoppingBag className="h-5 w-5"/></div>
            <div><h2 className="font-display text-lg font-black">Comprar no Bazar do Bié</h2><p className="text-sm text-muted-foreground">A tua conta pessoal já permite utilizar a plataforma como comprador.</p></div>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link to="/pesquisa" className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground">Explorar produtos <ArrowRight className="h-4 w-4"/></Link>
            <Link to="/acompanhar-encomenda" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-semibold"><Package className="h-4 w-4"/>Acompanhar encomenda</Link>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">As novas encomendas feitas com esta conta ficam associadas ao teu histórico pessoal. As compras antigas feitas sem sessão continuam acessíveis pelo código de acompanhamento.</p>
        </section>

        <section className={cardClass}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-black">As minhas compras</h2>
              <p className="text-sm text-muted-foreground">As 50 encomendas mais recentes associadas a esta conta.</p>
            </div>
            <Link to="/acompanhar-encomenda" className="text-sm font-semibold text-primary">Acompanhar por código</Link>
          </div>
          {buyerOrders.isLoading ? (
            <p className="mt-4 text-sm text-muted-foreground">A carregar o histórico de compras…</p>
          ) : buyerOrders.isError ? (
            <div className="mt-4 rounded-xl border border-destructive/20 p-3 text-sm">
              <p>Não foi possível carregar as tuas compras.</p>
              <button type="button" onClick={() => void buyerOrders.refetch()} className="mt-2 font-semibold text-primary">Tentar novamente</button>
            </div>
          ) : !buyerOrders.data?.length ? (
            <p className="mt-4 rounded-xl bg-muted/40 p-4 text-sm text-muted-foreground">Ainda não existem encomendas associadas a esta conta. Quando finalizares uma compra com sessão iniciada, ela aparecerá aqui.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {buyerOrders.data.map((order: any) => (
                <article key={order.id} className="rounded-xl border border-border p-3 sm:p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-semibold">{order.productName}</h3>
                      <p className="mt-1 text-xs text-muted-foreground">{order.quantity} unidade(s) · {new Date(order.createdAt).toLocaleString("pt-AO")}</p>
                    </div>
                    <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-bold text-primary">{({active:"A aguardar confirmação",confirmed:"Confirmada",preparing:"Em preparação",shipped:"Enviada",delivered:"Entregue",refused:"Recusada",cancelled:"Cancelada",expired:"Expirada",expired_sold:"Concluída automaticamente"} as Record<string,string>)[order.status] || order.status}</span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                    <div><p className="text-[11px] text-muted-foreground">Código de acompanhamento</p><p className="font-mono text-sm font-bold tracking-wider">{order.trackingCode || "Indisponível"}</p></div>
                    <Link to="/acompanhar-encomenda" className="text-sm font-semibold text-primary">Ver acompanhamento</Link>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">Total registado: {formatKz(order.unitPrice * order.quantity + order.deliveryFee)}</p>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-3">
          <div><h2 className="font-display text-xl font-black">Os meus serviços</h2><p className="text-sm text-muted-foreground">Ativa apenas os perfis de que precisas. A ativação não cria outra conta de acesso.</p></div>
          <div className="grid gap-3 sm:grid-cols-2">
            <article className={cardClass}>
              <div className="flex items-start gap-3"><Store className="mt-0.5 h-6 w-6 text-primary"/><div className="min-w-0 flex-1"><h3 className="font-bold">Vendedor</h3><p className="mt-1 text-sm text-muted-foreground">{sellerBlocked ? "O perfil comercial está bloqueado ou suspenso." : sellerConfigured ? (data?.seller?.store_name || "Perfil comercial activo.") : "Cria o teu perfil comercial para publicar produtos e gerir vendas."}</p></div></div>
              {sellerConfigured || sellerBlocked ? (
                <Link to="/painel" className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-semibold">Abrir painel do vendedor <ArrowRight className="h-4 w-4"/></Link>
              ) : (
                <button type="button" onClick={() => setSellerFormOpen((open) => !open)} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground">{sellerFormOpen ? "Fechar formulário" : data?.seller ? "Completar perfil de vendedor" : "Activar perfil de vendedor"}</button>
              )}
            </article>

            <article className={cardClass}>
              <div className="flex items-start gap-3"><CarFront className="mt-0.5 h-6 w-6 text-primary"/><div className="min-w-0 flex-1"><h3 className="font-bold">Passageiro</h3><p className="mt-1 text-sm text-muted-foreground">{data?.passenger ? "Perfil de passageiro registado. A verificação do BI é gerida separadamente." : "Regista os dados de identificação necessários para utilizar o Bazar Seguro."}</p></div></div>
              <Link to={data?.passenger ? "/mototaxi-passageiro" : "/mototaxi-cadastro"} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-semibold">{data?.passenger ? "Abrir área de passageiro" : "Activar perfil de passageiro"} <ArrowRight className="h-4 w-4"/></Link>
            </article>

            <article className={cardClass}>
              <div className="flex items-start gap-3"><Bike className="mt-0.5 h-6 w-6 text-primary"/><div className="min-w-0 flex-1"><h3 className="font-bold">Motorista</h3><p className="mt-1 text-sm text-muted-foreground">{data?.driver ? "Candidatura registada. A recepção de viagens depende da aprovação administrativa." : "Candidata-te como motorista e submete os documentos para verificação."}</p></div></div>
              <Link to="/mototaxi-motorista" className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-semibold">{data?.driver ? "Abrir painel de motorista" : "Candidatar-me como motorista"} <ArrowRight className="h-4 w-4"/></Link>
              {data?.driver && <p className="mt-2 text-xs text-muted-foreground">Estado: {data.driver.approval_status}</p>}
            </article>

            <article className={cardClass}>
              <div className="flex items-start gap-3"><Users className="mt-0.5 h-6 w-6 text-primary"/><div className="min-w-0 flex-1"><h3 className="font-bold">Afiliado</h3><p className="mt-1 text-sm text-muted-foreground">{data?.affiliate ? "Já tens um perfil de afiliado associado a esta conta." : "Consulta os planos e solicita a adesão ao programa de afiliados."}</p></div></div>
              <Link to="/afiliados" className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-semibold">{data?.affiliate ? "Abrir painel de afiliado" : "Conhecer o programa"} <ArrowRight className="h-4 w-4"/></Link>
            </article>
          </div>
        </section>

        {sellerFormOpen && (
          <section className={cardClass}>
            <h2 className="font-display text-lg font-black">Activar perfil de vendedor</h2>
            <p className="mt-1 text-sm text-muted-foreground">Estes dados criam ou completam o teu perfil comercial. A conta pessoal e o histórico de autenticação permanecem os mesmos.</p>
            <form onSubmit={submitSellerActivation} className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm font-semibold">Nome completo<input required minLength={3} className={inputClass} value={sellerForm.fullName} onChange={(e) => setSellerForm((v) => ({...v,fullName:e.target.value}))}/></label>
              <label className="space-y-1 text-sm font-semibold">Nome da loja<input required minLength={2} className={inputClass} value={sellerForm.storeName} onChange={(e) => setSellerForm((v) => ({...v,storeName:e.target.value}))} placeholder="Nome comercial"/></label>
              <label className="space-y-1 text-sm font-semibold">Telefone<input required type="tel" className={inputClass} value={sellerForm.phone} onChange={(e) => setSellerForm((v) => ({...v,phone:e.target.value}))}/></label>
              <label className="space-y-1 text-sm font-semibold">Província<input required className={inputClass} value={sellerForm.province} onChange={(e) => setSellerForm((v) => ({...v,province:e.target.value}))}/></label>
              <label className="space-y-1 text-sm font-semibold">Município<input required className={inputClass} value={sellerForm.municipality} onChange={(e) => setSellerForm((v) => ({...v,municipality:e.target.value}))}/></label>
              <label className="space-y-1 text-sm font-semibold">Endereço / bairro<input required className={inputClass} value={sellerForm.address} onChange={(e) => setSellerForm((v) => ({...v,address:e.target.value}))}/></label>
              <div className="sm:col-span-2"><button disabled={sellerBusy} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">{sellerBusy ? <Loader2 className="h-4 w-4 animate-spin"/> : <CheckCircle2 className="h-4 w-4"/>}{sellerBusy ? "A activar…" : "Confirmar activação"}</button></div>
            </form>
          </section>
        )}
      </main>
      <SiteFooter/>
    </>
  );
}
