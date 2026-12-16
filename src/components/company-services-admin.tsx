import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useSession } from "@/hooks/use-session";
import { getCompanyServicePricesAdminData, updateCompanyServicePrices } from "@/lib/company-services.functions";

type PricingOption = { label: string; billing_unit: "fixo"|"hora"|"dia"|"semana"|"mes"|"execucao"|"a_partir"|"orcamento"; amount: number|null; vehicle_type: "carro"|"motorizada"|"qualquer"|null; wash_type: string|null };
type ServicePrice = { id: string; title: string; pricing_options: PricingOption[]; price_display_enabled: boolean };
const input = "min-h-10 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm";
const units: Array<{value: PricingOption["billing_unit"];label:string}> = [{value:"fixo",label:"Preço fixo"},{value:"hora",label:"Por hora"},{value:"dia",label:"Por dia"},{value:"semana",label:"Por semana"},{value:"mes",label:"Por mês"},{value:"execucao",label:"Por execução"},{value:"a_partir",label:"A partir de"},{value:"orcamento",label:"Sob orçamento"}];

export function CompanyServicesAdminPanel() {
  const qc = useQueryClient();
  const { user } = useSession();
  const runGet = useServerFn(getCompanyServicePricesAdminData);
  const runSave = useServerFn(updateCompanyServicePrices);
  const [drafts, setDrafts] = useState<Record<string, PricingOption[]>>({});
  const [busyId, setBusyId] = useState("");
  const services = useQuery<ServicePrice[]>({
    queryKey: ["admin-company-service-prices"],
    queryFn: async () => {
      if (!user?.id) throw new Error("Sessão administrativa não encontrada.");
      const rows = await runGet();
      return rows.map((service) => ({
        id: service.id,
        title: service.title,
        price_display_enabled: service.price_display_enabled,
        pricing_options: (service.pricing_options ?? []) as PricingOption[],
      }));
    },
  });
  function currentOptions(service: ServicePrice) { return drafts[service.id] ?? service.pricing_options ?? []; }
  function updateOption(service: ServicePrice, index: number, patch: Partial<PricingOption>) {
    setDrafts(previous => ({ ...previous, [service.id]: currentOptions(service).map((option, i) => i === index ? { ...option, ...patch } : option) }));
  }
  function addOption(service: ServicePrice) {
    setDrafts(previous => ({ ...previous, [service.id]: [...currentOptions(service), { label: "Preço mínimo", billing_unit: "a_partir", amount: null, vehicle_type: null, wash_type: null }] }));
  }
  async function save(service: ServicePrice) {
    setBusyId(service.id);
    try {
      const options = currentOptions(service).map(option => ({ ...option, amount: option.amount === null ? null : Number(option.amount) }));
      await runSave({ data: { serviceId: service.id, pricing_options: options } });
      setDrafts(previous => { const next = { ...previous }; delete next[service.id]; return next; });
      await qc.invalidateQueries({ queryKey: ["admin-company-service-prices"] });
      await qc.invalidateQueries({ queryKey: ["company-services-public"] });
      toast.success("Preços do serviço actualizados.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível guardar os preços."); }
    finally { setBusyId(""); }
  }
  if (services.isLoading) return <p className="text-sm text-muted-foreground">A carregar serviços e preços…</p>;
  if (services.isError) return <div className="space-y-3 rounded-xl border border-destructive/30 p-4 text-sm"><p className="font-bold">Não foi possível carregar os serviços.</p><p className="text-muted-foreground">{services.error instanceof Error ? services.error.message : "Erro de ligação à base de dados."}</p><button type="button" onClick={() => void services.refetch()} className="rounded-lg border border-border px-3 py-2 font-semibold">Tentar novamente</button></div>;
  return <div className="space-y-5"><header><p className="text-xs font-bold uppercase tracking-widest text-primary">Gestão de preços</p><h1 className="mt-1 font-display text-2xl font-black">Preços dos serviços</h1><p className="mt-1 text-sm text-muted-foreground">Altere apenas os preços dos serviços publicados. As restantes informações do catálogo não são modificadas.</p></header>
    {services.data?.length ? services.data.map(service => <article key={service.id} className="space-y-4 rounded-2xl border border-border bg-card p-4"><div><h2 className="font-display text-lg font-bold">{service.title}</h2><p className="text-xs text-muted-foreground">O valor apresentado ao público será indicado como “Desde” e funciona como preço inicial.</p></div>
      <div className="space-y-3">{currentOptions(service).map((option,index) => <div key={index} className="grid gap-2 rounded-xl bg-secondary/40 p-3 sm:grid-cols-[minmax(0,1fr)_150px_180px_auto]"><label className="space-y-1 text-xs font-semibold">Descrição do preço<input className={input} value={option.label} onChange={e=>updateOption(service,index,{label:e.target.value})}/></label><label className="space-y-1 text-xs font-semibold">Tipo<select className={input} value={option.billing_unit} onChange={e=>updateOption(service,index,{billing_unit:e.target.value as PricingOption["billing_unit"]})}>{units.map(unit=><option key={unit.value} value={unit.value}>{unit.label}</option>)}</select></label><label className="space-y-1 text-xs font-semibold">Preço mínimo (Kz)<input type="number" min="0" step="1" className={input} placeholder="Ex.: 4000" value={option.amount ?? ""} onChange={e=>updateOption(service,index,{amount:e.target.value===""?null:Number(e.target.value)})}/></label><button type="button" onClick={()=>setDrafts(previous=>({...previous,[service.id]:currentOptions(service).filter((_,i)=>i!==index)}))} className="self-end rounded-lg border border-border px-3 py-2 text-xs font-semibold">Remover</button></div>)}</div>
      <div className="flex flex-wrap items-center gap-2"><button type="button" onClick={()=>addOption(service)} className="rounded-xl border border-border px-3 py-2 text-sm font-semibold">Adicionar preço</button><button type="button" disabled={busyId===service.id} onClick={()=>void save(service)} className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50">{busyId===service.id?"A guardar…":"Guardar preços"}</button></div>
    </article>) : <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Ainda não existem serviços no catálogo.</p>}
  </div>;
}
