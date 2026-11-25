import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CheckCircle2, Clock3, XCircle, Copy, Building2, Users, Search,
  Ban, ShieldCheck, RefreshCw, Wallet, TrendingUp, Eye,
  AlertTriangle, Banknote,
} from "lucide-react";
import { toast } from "sonner";
import { formatDateTime, formatKz } from "@/lib/format";
import {
  getAdminAffiliatePayoutRequests, getPlatformAffiliateCampaign, reviewAffiliatePayout,
  getAdminAffiliateSubscriptionRequests, reviewAffiliateSubscriptionRequest,
  getAdminAffiliateOverview, getAdminAffiliateDetails, getAdminAffiliateRecruitment,
  getAffiliateProgramSettings, saveAffiliateProgramSettings, setAffiliateStatus,
  reviewAffiliateRecruitmentAttribution,
} from "@/lib/affiliate.functions";

const button = "inline-flex min-h-9 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition disabled:opacity-50";
const primary = button + " bg-primary text-primary-foreground";
const outline = button + " border border-border bg-background hover:bg-secondary";
const panel = "rounded-2xl border border-border bg-card p-4 sm:p-5";
const badgeClasses: Record<string,string> = {
  active: "bg-emerald-500/10 text-emerald-700",
  suspended: "bg-rose-500/10 text-rose-700",
  expired: "bg-amber-500/10 text-amber-700",
  em_analise: "bg-amber-500/10 text-amber-700",
  em_processamento: "bg-blue-500/10 text-blue-700",
  pago: "bg-emerald-500/10 text-emerald-700",
  rejeitado: "bg-rose-500/10 text-rose-700",
  cancelado: "bg-slate-500/10 text-slate-600",
  pending: "bg-amber-500/10 text-amber-700",
  approved: "bg-emerald-500/10 text-emerald-700",
  suspicious: "bg-orange-500/10 text-orange-700",
};
const badgeLabels: Record<string,string> = {
  active: "Activo", suspended: "Bloqueado", expired: "Adesão expirada",
  em_analise: "Pendente", em_processamento: "Em processamento",
  pago: "Pago", rejeitado: "Rejeitado", cancelado: "Cancelado",
  pending: "Pendente", approved: "Aprovado", suspicious: "Em investigação",
};
function StateBadge({ value }: { value:string }) {
  return <span className={"inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold " + (badgeClasses[value] || "bg-secondary text-muted-foreground")}>{badgeLabels[value] || value}</span>;
}
function Metric({ label,value,icon }: { label:string;value:string;icon?:React.ReactNode }) {
  return <article className="rounded-xl border border-border bg-card p-3"><div className="flex items-center gap-2 text-muted-foreground">{icon}<span className="text-[10px] font-semibold">{label}</span></div><p className="mt-1.5 font-display text-lg font-black">{value}</p></article>;
}

export function AffiliateAdminPanel() {
  const qc = useQueryClient();
  const [busyId,setBusyId] = useState("");
  const [approvedPlanMonths,setApprovedPlanMonths] = useState<Record<string,number>>({});
  const [search,setSearch] = useState("");
  const [filter,setFilter] = useState("todos");
  const [selectedAffiliateId,setSelectedAffiliateId] = useState("");
  const [payingId,setPayingId] = useState("");
  const [paymentDate,setPaymentDate] = useState(new Date().toISOString().slice(0,10));
  const [paymentReference,setPaymentReference] = useState("");
  const [paymentObservation,setPaymentObservation] = useState("");
  const [settingsDraft,setSettingsDraft] = useState({minimum:5000,daily:25000,rewardPercent:5,rewardMonths:6});
  const [settingsBusy,setSettingsBusy] = useState(false);
  const [adminTab,setAdminTab] = useState("overview");

  const getRequests = useServerFn(getAdminAffiliatePayoutRequests);
  const getPlatformCampaign = useServerFn(getPlatformAffiliateCampaign);
  const getSubscriptions = useServerFn(getAdminAffiliateSubscriptionRequests);
  const getOverview = useServerFn(getAdminAffiliateOverview);
  const getDetails = useServerFn(getAdminAffiliateDetails);
  const getRecruitment = useServerFn(getAdminAffiliateRecruitment);
  const getSettings = useServerFn(getAffiliateProgramSettings);
  const saveSettings = useServerFn(saveAffiliateProgramSettings);
  const changeAffiliateStatus = useServerFn(setAffiliateStatus);
  const reviewRecruitment = useServerFn(reviewAffiliateRecruitmentAttribution);
  const review = useServerFn(reviewAffiliatePayout);
  const reviewSubscription = useServerFn(reviewAffiliateSubscriptionRequest);
  const overview = useQuery({queryKey:["admin-affiliate-overview"],queryFn:()=>getOverview(),refetchInterval:30000});
  const detail = useQuery({queryKey:["admin-affiliate-detail",selectedAffiliateId],enabled:!!selectedAffiliateId,queryFn:()=>getDetails({data:{affiliateId:selectedAffiliateId}})});
  const recruitment = useQuery({queryKey:["admin-affiliate-recruitment"],queryFn:()=>getRecruitment(),refetchInterval:30000});
  const settings = useQuery({queryKey:["admin-affiliate-settings"],queryFn:()=>getSettings()});
  const platform = useQuery({queryKey:["admin-platform-affiliate-campaign"],queryFn:()=>getPlatformCampaign(),refetchInterval:30000});
  const subscriptions = useQuery({queryKey:["admin-affiliate-subscription-requests"],queryFn:()=>getSubscriptions(),refetchInterval:15000});
  const payouts = useQuery({queryKey:["admin-affiliate-payout-requests"],queryFn:()=>getRequests(),refetchInterval:15000});

  useEffect(()=>{
    if(settings.data) setSettingsDraft({
      minimum:Number(settings.data.minimum_payout_kz??5000),
      daily:Number(settings.data.daily_payout_limit_kz??25000),
      rewardPercent:Number(settings.data.referral_reward_percent??5),
      rewardMonths:Number(settings.data.referral_reward_months??6),
    });
  },[settings.data]);

  const filteredAffiliates=useMemo(()=>{
    const rows=overview.data?.affiliates??[];
    const q=search.trim().toLocaleLowerCase("pt");
    return rows.filter((a:any)=>{
      const matchesText=!q||[a.full_name,a.code,a.phone].some((v:any)=>String(v??"").toLocaleLowerCase("pt").includes(q));
      const matchesFilter=filter==="todos"||(filter==="ativos"&&a.status==="active"&&!!a.subscription_expires_at&&new Date(a.subscription_expires_at).getTime()>Date.now())||(filter==="bloqueados"&&a.status==="suspended")||(filter==="expirados"&&(a.status==="active"&&(!a.subscription_expires_at||new Date(a.subscription_expires_at).getTime()<=Date.now())));
      return matchesText&&matchesFilter;
    });
  },[overview.data,search,filter]);

  async function refreshAffiliateData(){
    await Promise.all([
      qc.invalidateQueries({queryKey:["admin-affiliate-overview"]}),
      qc.invalidateQueries({queryKey:["admin-affiliate-detail"]}),
      qc.invalidateQueries({queryKey:["admin-affiliate-recruitment"]}),
      qc.invalidateQueries({queryKey:["admin-affiliate-settings"]}),
      qc.invalidateQueries({queryKey:["admin-affiliate-payout-requests"]}),
      qc.invalidateQueries({queryKey:["admin-affiliate-subscription-requests"]}),
    ]);
  }

  async function decideSubscription(id:string,decision:"approved"|"rejected",months?:number){
    const note=window.prompt(decision==="rejected"?"Motivo da rejeição da adesão:":"Observação administrativa (opcional):","")??"";
    if(decision==="rejected"&&!note.trim()){toast.error("Indica o motivo da rejeição.");return;}
    setBusyId(id);
    try{
      await reviewSubscription({data:{requestId:id,decision,...(months?{approvedMonths:months as 1|3|6|12}:{}),adminNote:note}});
      await refreshAffiliateData();
      toast.success(decision==="approved"?"Adesão aprovada e conta activada.":"Pedido de adesão rejeitado.");
    }catch(error){toast.error(error instanceof Error?error.message:"Não foi possível rever a adesão.");}
    finally{setBusyId("");}
  }

  async function changePayout(id:string,decision:"em_processamento"|"pago"|"rejeitado"|"cancelado"){
    let adminNote="";
    if(decision==="rejeitado"||decision==="cancelado"){
      adminNote=window.prompt(decision==="rejeitado"?"Motivo da rejeição:":"Motivo do cancelamento:","")??"";
      if(!adminNote.trim()){toast.error("Indica o motivo.");return;}
    }
    if(decision==="pago"&&!paymentDate){
      toast.error("Indica a data do pagamento.");return;
    }
    setBusyId(id);
    try{
      await review({data:{
        requestId:id,decision,adminNote,
        ...(decision==="pago"?{paymentDate,paymentReference,paymentObservation}:{}),
      }});
      setPayingId("");setPaymentReference("");setPaymentObservation("");
      await refreshAffiliateData();
      toast.success(decision==="em_processamento"?"Pedido passou para processamento.":decision==="pago"?"Pagamento registado.":decision==="cancelado"?"Pedido cancelado e saldo libertado.":"Pedido rejeitado e saldo devolvido.");
    }catch(error){toast.error(error instanceof Error?error.message:"Não foi possível actualizar o pedido.");}
    finally{setBusyId("");}
  }

  async function saveProgramSettings(){
    setSettingsBusy(true);
    try{
      await saveSettings({data:{
        minimumPayoutKz:Number(settingsDraft.minimum),
        dailyPayoutLimitKz:Number(settingsDraft.daily),
        referralRewardPercent:Number(settingsDraft.rewardPercent),
        referralRewardMonths:Number(settingsDraft.rewardMonths),
      }});
      await qc.invalidateQueries({queryKey:["admin-affiliate-settings"]});
      toast.success("Regras do programa actualizadas.");
    }catch(error){toast.error(error instanceof Error?error.message:"Não foi possível guardar as regras.");}
    finally{setSettingsBusy(false);}
  }

  async function toggleAffiliate(a:any){
    const next=a.status==="active"?"suspended":"active";
    const reason=next==="suspended"?(window.prompt("Motivo do bloqueio do afiliado:","")??""):"";
    if(next==="suspended"&&!reason.trim()){toast.error("Indica o motivo do bloqueio.");return;}
    setBusyId(a.id);
    try{
      await changeAffiliateStatus({data:{affiliateId:a.id,status:next,reason}});
      await refreshAffiliateData();
      toast.success(next==="active"?"Afiliado reactivado.":"Afiliado bloqueado. Os saldos e históricos foram preservados.");
    }catch(error){toast.error(error instanceof Error?error.message:"Não foi possível alterar o estado.");}
    finally{setBusyId("");}
  }

  async function reviewReferral(id:string,decision:"reviewed"|"suspicious"|"rejected"){
    const note=window.prompt(decision==="reviewed"?"Nota da verificação (opcional):":decision==="suspicious"?"Motivo da suspeita:":"Motivo da rejeição da referência:","")??"";
    if(decision!=="reviewed"&&!note.trim()){toast.error("Indica a nota de revisão.");return;}
    setBusyId(id);
    try{
      await reviewRecruitment({data:{attributionId:id,decision,note}});
      await refreshAffiliateData();
      toast.success(decision==="reviewed"?"Referência confirmada.":decision==="suspicious"?"Referência marcada para investigação.":"Referência rejeitada; recompensas não pagas anuladas.");
    }catch(error){toast.error(error instanceof Error?error.message:"Não foi possível rever a referência.");}
    finally{setBusyId("");}
  }

  const metric=overview.data?.metrics;
  const pendingPayouts=(payouts.data??[]).filter((p:any)=>["em_analise","em_processamento"].includes(p.status));

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-3 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="font-display text-2xl font-black">Gestão de afiliados</h1><p className="mt-1 text-sm text-muted-foreground">Selecciona a área que pretendes gerir.</p></div>
        <button className={outline} onClick={()=>void refreshAffiliateData()}><RefreshCw className="h-4 w-4"/>Actualizar dados</button>
      </div>
      <nav className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-7" aria-label="Secções de afiliados">
        {([{id:"overview",label:"Resumo"},{id:"affiliates",label:"Afiliados"},{id:"payouts",label:"Levantamentos"},{id:"subscriptions",label:"Adesões"},{id:"recruitment",label:"Recrutamento"},{id:"institutional",label:"Institucional"},{id:"settings",label:"Regras"}] as const).map(t=><button key={t.id} type="button" className={(adminTab===t.id?primary:outline)+" min-h-10"} onClick={()=>setAdminTab(t.id)}>{t.label}</button>)}
      </nav>
      <div className={panel+(adminTab==="overview"?"":" hidden")}><h2 className="font-display text-lg font-black">Resumo</h2><p className="mt-1 text-sm text-muted-foreground">Selecciona uma área para gerir os registos detalhados.</p><div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">{[{label:"Afiliados",value:metric?.total??0},{label:"Activos",value:metric?.active??0},{label:"Adesões pendentes",value:metric?.pendingApprovals??0},{label:"Levantamentos pendentes",value:formatKz(metric?.payoutPending??0)}].map((m,i)=><Metric key={i} label={m.label} value={String(m.value)}/>)}</div></div>

      <div className={adminTab==="settings"?"grid grid-cols-2 gap-2 sm:grid-cols-4 hidden":"grid grid-cols-2 gap-2 sm:grid-cols-4"}>
        <Metric label="Afiliados" value={String(metric?.total??0)} icon={<Users className="h-4 w-4"/>}/>
        <Metric label="Activos" value={String(metric?.active??0)} icon={<ShieldCheck className="h-4 w-4"/>}/>
        <Metric label="Bloqueados" value={String(metric?.blocked??0)} icon={<Ban className="h-4 w-4"/>}/>
        <Metric label="Adesões pendentes" value={String(metric?.pendingApprovals??0)} icon={<Clock3 className="h-4 w-4"/>}/>
        <Metric label="Comissões geradas" value={formatKz(metric?.commissionsGenerated??0)} icon={<TrendingUp className="h-4 w-4"/>}/>
        <Metric label="Saldo disponível" value={formatKz(metric?.available??0)} icon={<Wallet className="h-4 w-4"/>}/>
        <Metric label="Levantamentos pendentes" value={formatKz(metric?.payoutPending??0)} icon={<Clock3 className="h-4 w-4"/>}/>
        <Metric label="Pagamentos efectuados" value={formatKz(metric?.paid??0)} icon={<Banknote className="h-4 w-4"/>}/>
      </div>

      <section className={panel+(adminTab==="settings"?"":" hidden")}>
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-display text-lg font-black">Regras financeiras e recompensas</h2><p className="text-xs text-muted-foreground">Os limites e o modelo inicial de recrutamento podem ser alterados aqui.</p></div><button className={primary} disabled={settingsBusy} onClick={()=>void saveProgramSettings()}><CheckCircle2 className="h-4 w-4"/>Guardar parâmetros</button></div>
        {settings.isLoading?<p className="mt-3 text-sm text-muted-foreground">A carregar parâmetros…</p>:settings.isError?<p className="mt-3 text-sm text-destructive">Não foi possível carregar as regras do programa.</p>:<div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-semibold text-muted-foreground">Mínimo por levantamento (Kz)<input type="number" min="0" value={settingsDraft.minimum} onChange={e=>setSettingsDraft(v=>({...v,minimum:Number(e.target.value)}))} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm font-bold text-foreground"/></label>
          <label className="text-xs font-semibold text-muted-foreground">Limite diário por afiliado (Kz)<input type="number" min="1" value={settingsDraft.daily} onChange={e=>setSettingsDraft(v=>({...v,daily:Number(e.target.value)}))} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm font-bold text-foreground"/></label>
          <label className="text-xs font-semibold text-muted-foreground">Recompensa de recrutamento (%)<input type="number" min="0" max="100" step="0.1" value={settingsDraft.rewardPercent} onChange={e=>setSettingsDraft(v=>({...v,rewardPercent:Number(e.target.value)}))} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm font-bold text-foreground"/></label>
          <label className="text-xs font-semibold text-muted-foreground">Duração da recompensa (meses)<input type="number" min="1" max="36" value={settingsDraft.rewardMonths} onChange={e=>setSettingsDraft(v=>({...v,rewardMonths:Number(e.target.value)}))} className="mt-1 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm font-bold text-foreground"/></label>
        </div>}
        <p className="mt-3 text-xs text-muted-foreground">Prazo divulgado ao afiliado: 24 a 72 horas após a aprovação. A recompensa só incide sobre comissões directas entregues/confirmadas, durante um nível e sem remuneração por inscrição.</p>
      </section>

      <section className={panel+(adminTab==="subscriptions"?"":" hidden")}>
        <h2 className="font-display text-lg font-black">Pedidos de adesão</h2>
        <p className="mt-1 text-xs text-muted-foreground">Confirma o comprovativo recebido no WhatsApp. A aprovação cria ou renova a adesão e gera o código de afiliado.</p>
        {subscriptions.isLoading?<p className="mt-3 text-sm text-muted-foreground">A carregar pedidos…</p>:subscriptions.isError?<p className="mt-3 text-sm text-destructive">Não foi possível carregar pedidos de adesão.</p>:(subscriptions.data??[]).length===0?<p className="mt-3 rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">Não existem pedidos de adesão.</p>:<div className="mt-3 space-y-3">{(subscriptions.data??[]).map((r:any)=><article key={r.id} className="rounded-xl border border-border p-3">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-bold">{r.full_name}</p><p className="text-[11px] text-muted-foreground">{r.phone||"Sem telefone"} · {formatDateTime(r.created_at)}</p></div><StateBadge value={r.status}/></div>
          <div className="mt-2 grid grid-cols-3 gap-2 text-xs"><div className="rounded-lg bg-secondary/60 p-2"><span className="text-muted-foreground">Plano</span><strong className="mt-1 block">{r.months===1?"Mensal":r.months===3?"Trimestral":r.months===6?"Semestral":"Anual"}</strong></div><div className="rounded-lg bg-secondary/60 p-2"><span className="text-muted-foreground">Desconto</span><strong className="mt-1 block">{r.discount_percent}%</strong></div><div className="rounded-lg bg-secondary/60 p-2"><span className="text-muted-foreground">Declarado</span><strong className="mt-1 block">{formatKz(Number(r.amount_kz))}</strong></div></div>
          {r.status==="pending"&&<div className="mt-3 space-y-2"><p className="text-xs font-semibold">Plano a activar após confirmar o pagamento:</p><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{[{months:1,label:"Mensal",price:999},{months:3,label:"Trimestral",price:2847},{months:6,label:"Semestral",price:5335},{months:12,label:"Anual",price:9950}].map(p=><button key={p.months} className={"rounded-lg border p-2 text-left text-xs "+((approvedPlanMonths[r.id]??r.months)===p.months?"border-primary bg-primary/5":"border-border")} onClick={()=>setApprovedPlanMonths(v=>({...v,[r.id]:p.months}))}><strong>{p.label}</strong><p>{formatKz(p.price)}</p></button>)}</div><div className="flex flex-wrap gap-2"><button className={primary} disabled={busyId===r.id} onClick={()=>void decideSubscription(r.id,"approved",approvedPlanMonths[r.id]??r.months)}><CheckCircle2 className="h-4 w-4"/>Aprovar plano escolhido</button><button className={outline+" text-destructive"} disabled={busyId===r.id} onClick={()=>void decideSubscription(r.id,"rejected")}><XCircle className="h-4 w-4"/>Rejeitar</button></div></div>}
          {r.admin_note&&<p className="mt-2 text-xs text-muted-foreground">Nota: {r.admin_note}</p>}
        </article>)}</div>}
      </section>

      <section className={panel+(adminTab==="payouts"?"":" hidden")}>
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-display text-lg font-black">Pedidos de levantamento</h2><p className="text-xs text-muted-foreground">O valor já está reservado no saldo. Rejeitar ou cancelar devolve a parte não paga.</p></div><span className="rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-700">{pendingPayouts.length} pendente(s)</span></div>
        {payouts.isLoading?<p className="mt-3 text-sm text-muted-foreground">A carregar levantamentos…</p>:payouts.isError?<p className="mt-3 text-sm text-destructive">Não foi possível carregar levantamentos.</p>:!(payouts.data??[]).length?<p className="mt-3 rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">Não existem pedidos de levantamento.</p>:<div className="mt-3 space-y-3">{(payouts.data??[]).map((r:any)=><article key={r.id} className="rounded-xl border border-border p-3">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-bold">{r.affiliate_name} · {r.affiliate_code}</p><p className="text-[11px] text-muted-foreground">{r.affiliate_phone||"Sem telefone"} · {formatDateTime(r.requested_at)}</p><p className="mt-1 font-display text-xl font-black text-primary">{formatKz(Number(r.amount_kz))}</p></div><StateBadge value={r.status}/></div>
          {r.note&&<p className="mt-1 text-xs text-muted-foreground">{r.note}</p>}
          {r.admin_note&&<p className="mt-1 text-xs text-muted-foreground">Nota: {r.admin_note}</p>}
          {r.status==="pago"&&<p className="mt-1 text-xs text-muted-foreground">Pago em {r.payment_date||"data não registada"} · {r.payment_reference||"sem referência"}</p>}
          {["em_analise","em_processamento"].includes(r.status)&&<div className="mt-3 space-y-2">
            <div className="flex flex-wrap gap-2">{r.status==="em_analise"&&<button className={outline} disabled={busyId===r.id} onClick={()=>void changePayout(r.id,"em_processamento")}><Clock3 className="h-4 w-4"/>Iniciar processamento</button>}
              <button className={primary} disabled={busyId===r.id} onClick={()=>{setPayingId(payingId===r.id?"":r.id);setPaymentDate(new Date().toISOString().slice(0,10));}}><CheckCircle2 className="h-4 w-4"/>Registar pagamento</button>
              <button className={outline+" text-destructive"} disabled={busyId===r.id} onClick={()=>void changePayout(r.id,"rejeitado")}><XCircle className="h-4 w-4"/>Rejeitar</button>
              <button className={outline} disabled={busyId===r.id} onClick={()=>void changePayout(r.id,"cancelado")}>Cancelar</button>
            </div>
            {payingId===r.id&&<div className="grid gap-2 rounded-xl bg-secondary/50 p-3 sm:grid-cols-3"><label className="text-[11px] font-semibold text-muted-foreground">Data do pagamento<input type="date" value={paymentDate} onChange={e=>setPaymentDate(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground"/></label><label className="text-[11px] font-semibold text-muted-foreground">Referência da transferência (opcional)<input value={paymentReference} onChange={e=>setPaymentReference(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground"/></label><label className="text-[11px] font-semibold text-muted-foreground">Observação<input value={paymentObservation} onChange={e=>setPaymentObservation(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-sm text-foreground"/></label><div className="sm:col-span-3 flex gap-2"><button className={primary} disabled={busyId===r.id} onClick={()=>void changePayout(r.id,"pago")}>Confirmar pagamento</button><button className={outline} onClick={()=>setPayingId("")}>Fechar</button></div></div>}
          </div>}
        </article>)}</div>}
      </section>

      <section className={panel+(adminTab==="affiliates"?"":" hidden")}>
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-display text-lg font-black">Todos os afiliados</h2><p className="text-xs text-muted-foreground">Pesquisa, filtra e abre a ficha individual do afiliado.</p></div><span className="text-xs font-bold text-muted-foreground">{filteredAffiliates.length} registo(s)</span></div>
        <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_180px]"><label className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Pesquisar por nome, código ou telefone" className="h-10 w-full rounded-xl border border-border bg-background pl-9 pr-3 text-sm outline-none focus:border-primary"/></label><select value={filter} onChange={e=>setFilter(e.target.value)} className="h-10 rounded-xl border border-border bg-background px-3 text-sm"><option value="todos">Todos os estados</option><option value="ativos">Activos</option><option value="bloqueados">Bloqueados</option><option value="expirados">Adesão expirada</option></select></div>
        {overview.isLoading?<p className="mt-3 text-sm text-muted-foreground">A carregar afiliados…</p>:overview.isError?<p className="mt-3 text-sm text-destructive">Não foi possível carregar a lista de afiliados.</p>:filteredAffiliates.length===0?<p className="mt-3 rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">Nenhum afiliado corresponde à pesquisa.</p>:<div className="mt-3 space-y-2">{filteredAffiliates.map((a:any)=><article key={a.id} className="rounded-xl border border-border p-3">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-bold">{a.full_name}</p><p className="font-mono text-[11px] text-muted-foreground">{a.code} · {a.phone||"Sem telefone"}</p><p className="mt-1 text-[11px] text-muted-foreground">Registo: {formatDateTime(a.created_at)} · Convidados: {a.recruited_count}</p></div><StateBadge value={a.status==="suspended"?"suspended":a.subscription_expires_at&&new Date(a.subscription_expires_at).getTime()>Date.now()?"active":"expired"}/></div>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4"><Metric label="Cliques" value={String(a.clicks)}/><Metric label="Vendas" value={String(a.sales)}/><Metric label="Disponível" value={formatKz(a.available_kz)}/><Metric label="Aguardar entrega" value={formatKz(a.pending_kz)}/></div>
          <div className="mt-2 flex flex-wrap gap-2"><button className={outline} onClick={()=>setSelectedAffiliateId(selectedAffiliateId===a.id?"":a.id)}><Eye className="h-4 w-4"/>{selectedAffiliateId===a.id?"Fechar ficha":"Ver ficha individual"}</button><button className={a.status==="active"?outline+" text-destructive":primary} disabled={busyId===a.id} onClick={()=>void toggleAffiliate(a)}>{a.status==="active"?<><Ban className="h-4 w-4"/>Bloquear</>:<><ShieldCheck className="h-4 w-4"/>Reactivar</>}</button></div>
          {selectedAffiliateId===a.id&&<AffiliateDetail data={detail.data} summary={a} loading={detail.isLoading} error={detail.isError}/>}
        </article>)}</div>}
      </section>

      <section className={panel+(adminTab==="recruitment"?"":" hidden")}>
        <div className="flex items-center gap-2"><Users className="h-5 w-5 text-primary"/><h2 className="font-display text-lg font-black">Recrutamento e referências</h2></div>
        <p className="mt-1 text-xs text-muted-foreground">A atribuição é de um nível, fica bloqueada após o registo e não remunera a simples inscrição.</p>
        {recruitment.isLoading?<p className="mt-3 text-sm text-muted-foreground">A carregar referências…</p>:recruitment.isError?<p className="mt-3 text-sm text-destructive">Não foi possível carregar referências.</p>:!(recruitment.data??[]).length?<p className="mt-3 rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">Ainda não existem referências de recrutamento.</p>:<div className="mt-3 space-y-2">{(recruitment.data??[]).map((r:any)=><article key={r.id} className="rounded-xl border border-border p-3"><div className="flex flex-wrap justify-between gap-2"><div><p className="text-sm font-bold">{r.referred_profile?.full_name||"Utilizador convidado"}</p><p className="text-[11px] text-muted-foreground">Recrutador: {r.recruiter?.code||"—"} · {formatDateTime(r.created_at)}</p></div><StateBadge value={r.status==="captured"?"pending":r.status==="reviewed"?"approved":r.status}/></div>{r.recruited_affiliate&&<p className="mt-1 text-[11px] text-muted-foreground">Afiliado recrutado: <strong>{r.recruited_affiliate.code}</strong> · {r.recruited_affiliate.status}</p>}{(r.rewards??[]).length>0&&<div className="mt-2 rounded-lg bg-secondary/50 p-2"><p className="text-[10px] font-semibold text-muted-foreground">Recompensas geradas</p>{r.rewards.map((reward:any)=><p key={reward.id} className="mt-1 flex flex-wrap justify-between gap-2 text-[11px]"><span>{Number(reward.percent)}% sobre {formatKz(Number(reward.eligible_commission_amount_kz))}</span><strong>{formatKz(Number(reward.reward_amount_kz))} · {reward.status}</strong></p>)}</div>}{r.review_note&&<p className="mt-1 text-xs text-muted-foreground">Nota: {r.review_note}</p>}{r.status!=="rejected"&&<div className="mt-2 flex flex-wrap gap-2"><button className={outline} disabled={busyId===r.id} onClick={()=>void reviewReferral(r.id,"reviewed")}><CheckCircle2 className="h-4 w-4"/>Confirmar referência</button><button className={outline} disabled={busyId===r.id} onClick={()=>void reviewReferral(r.id,"suspicious")}><AlertTriangle className="h-4 w-4"/>Marcar suspeita</button><button className={outline+" text-destructive"} disabled={busyId===r.id} onClick={()=>void reviewReferral(r.id,"rejected")}><XCircle className="h-4 w-4"/>Rejeitar</button></div>}</article>)}</div>}
      </section>

      <section className={panel+(adminTab==="institutional"?"":" hidden")}>
        <div className="flex items-center gap-2"><Building2 className="h-5 w-5 text-primary"/><h2 className="font-display text-lg font-black">Afiliado institucional · Bazar do Bié</h2></div>
        <p className="mt-1 text-xs text-muted-foreground">Campanhas oficiais da plataforma, separadas dos resultados dos afiliados individuais.</p>
        {platform.isLoading?<p className="mt-3 text-sm text-muted-foreground">A carregar…</p>:platform.isError?<p className="mt-3 text-sm text-destructive">Não foi possível carregar a campanha institucional. Verifica a existência do código BAZARDO-BIE.</p>:<>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-secondary/50 p-3"><div><p className="text-[10px] font-semibold uppercase text-muted-foreground">Código oficial</p><p className="font-mono text-lg font-black">{platform.data?.affiliate.code}</p><p className="text-xs text-muted-foreground">{platform.data?.clicks??0} cliques · {formatKz(platform.data?.totals.available??0)} disponíveis</p></div><button className={outline} onClick={()=>void navigator.clipboard.writeText(platform.data!.affiliate.code).then(()=>toast.success("Código institucional copiado."))}><Copy className="h-4 w-4"/>Copiar código</button></div>
          <div className="mt-3"><h3 className="text-xs font-bold">Produtos autorizados para campanhas institucionais</h3>{(platform.data?.products??[]).length===0?<p className="mt-2 text-xs text-muted-foreground">Ainda não existem produtos autorizados.</p>:<div className="mt-2 grid gap-2 sm:grid-cols-2">{(platform.data?.products??[]).map((p:any)=><article key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-border p-3"><div className="min-w-0"><p className="truncate text-sm font-semibold">{p.name}</p><p className="text-[11px] text-muted-foreground">{formatKz(Number(p.price))} · {Number(p.affiliate_commission_percent)}%</p></div><button className={outline} onClick={()=>void navigator.clipboard.writeText(window.location.origin+"/produto/"+p.id+"?ref="+encodeURIComponent(platform.data!.affiliate.code)).then(()=>toast.success("Link institucional copiado."))}><Copy className="h-4 w-4"/>Copiar link</button></article>)}</div>}</div>
        </>}
      </section>
    </section>
  );
}

function AffiliateDetail({data,summary,loading,error}:{data:any;summary:any;loading:boolean;error:boolean}){
  if(loading)return <p className="mt-3 text-sm text-muted-foreground">A carregar ficha individual…</p>;
  if(error||!data)return <p className="mt-3 text-sm text-destructive">Não foi possível carregar a ficha.</p>;
  const a=data.affiliate;
  return <div className="mt-3 space-y-3 rounded-xl bg-secondary/40 p-3">
    <div className="flex flex-wrap justify-between gap-2"><div><p className="font-bold">{data.profile?.full_name||"Afiliado"}</p><p className="text-xs text-muted-foreground">{data.profile?.phone||"Sem telefone"} · {a.code}</p></div><StateBadge value={a.status}/></div>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4"><Metric label="Cliques" value={String(data.clicks)}/><Metric label="Vendas" value={String(summary.sales)}/><Metric label="Saldo disponível" value={formatKz(summary.available_kz)}/><Metric label="A aguardar entrega" value={formatKz(summary.pending_kz)}/><Metric label="Total pago" value={formatKz(summary.paid_kz)}/><Metric label="Comissões" value={formatKz(summary.commissions_total)}/><Metric label="Recompensas" value={formatKz(data.rewards.reduce((s:number,r:any)=>s+Number(r.reward_amount_kz),0))}/><Metric label="Levantamentos pendentes" value={formatKz(summary.payout_pending_kz)}/></div>
    <div className="grid gap-3 sm:grid-cols-2"><div><h3 className="text-xs font-bold">Histórico de comissões</h3><div className="mt-1 space-y-1">{data.commissions.slice(0,10).map((r:any)=><p key={r.id} className="flex justify-between gap-2 text-[11px]"><span className="truncate">{r.product_name_snapshot}</span><strong>{formatKz(Number(r.amount_kz))}</strong></p>)}</div></div><div><h3 className="text-xs font-bold">Histórico de levantamentos</h3><div className="mt-1 space-y-1">{data.payouts.slice(0,10).map((r:any)=><div key={r.id} className="flex flex-col gap-1 border-b border-border/60 pb-1"><p className="flex justify-between gap-2 text-[11px]"><span>{formatDateTime(r.requested_at)} · <StateBadge value={r.status}/></span><strong>{formatKz(Number(r.amount_kz))}</strong></p>{(data.payoutStatusHistory??[]).filter((event:any)=>event.payout_request_id===r.id).map((event:any)=><p key={event.id} className="text-[10px] text-muted-foreground">{formatDateTime(event.changed_at)} · {event.old_status||"novo"} → {event.new_status}{event.note?" · "+event.note:""}</p>)}</div>)}</div></div></div>
    <div><h3 className="text-xs font-bold">Afiliados recrutados ({data.referrals.length})</h3>{data.referrals.length===0?<p className="mt-1 text-xs text-muted-foreground">Sem referências registadas.</p>:data.referrals.slice(0,10).map((r:any)=><p key={r.id} className="mt-1 text-xs">{r.profile?.full_name||"Utilizador"} · {r.affiliate?.code||"Ainda não aderiu"}</p>)}</div>
    <div><h3 className="text-xs font-bold">Histórico de bloqueios e alterações</h3>{data.statusHistory.length===0?<p className="mt-1 text-xs text-muted-foreground">Sem alterações de estado registadas.</p>:data.statusHistory.map((r:any)=><p key={r.changed_at} className="mt-1 text-xs text-muted-foreground">{formatDateTime(r.changed_at)} · {r.old_status||"novo"} → {r.new_status} · {r.reason}</p>)}</div>
  </div>;
}
