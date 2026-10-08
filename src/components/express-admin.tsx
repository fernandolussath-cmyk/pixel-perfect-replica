import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent } from "react";
import { Activity, CheckCircle2, ClipboardList, MapPin, MapPinned, Package, Plus, Save, Settings2, Truck, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { adminSaveExpressSettings, adminUpdateExpressDelivery } from "@/lib/express.functions";
import { formatDate, formatKz } from "@/lib/format";

const statuses = [
  ["solicitacao_recebida","Solicitação recebida"],
  ["aguardando_confirmacao","Aguardando confirmação"],
  ["confirmada","Confirmada"],
  ["aguardando_recolha","Aguardando recolha"],
  ["em_recolha","Em recolha"],
  ["encomenda_recolhida","Encomenda recolhida"],
  ["em_transito","Em trânsito"],
  ["chegou_ao_destino","Chegou ao destino"],
  ["entregue","Entregue"],
  ["cancelada","Cancelada"],
  ["falha_entrega","Falha na entrega"],
] as const;

const labelStatus = (value:string) => statuses.find(([key])=>key===value)?.[1] ?? value;
const input = "h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary";

const normalTrackingStatuses = statuses.filter(([key]) =>
  !["cancelada", "falha_entrega"].includes(key),
);

function getCurrentDeliveryPosition(delivery:any) {
  const status = delivery?.delivery_status;
  const pickup = String(delivery?.pickup_address ?? "").trim();
  const destination = String(delivery?.delivery_address ?? "").trim();

  if (status === "solicitacao_recebida" || status === "aguardando_confirmacao") {
    return { title: "No ponto de controlo do Express", address: "Ainda não saiu para recolha.", detail: "A encomenda está no processo de confirmação administrativa." };
  }
  if (status === "confirmada" || status === "aguardando_recolha") {
    return { title: "A aguardar recolha", address: pickup || "Local de recolha não informado", detail: "A encomenda ainda está no local de recolha ou à espera de ser recolhida." };
  }
  if (status === "em_recolha") {
    return { title: "Em deslocação para recolha", address: pickup || "Local de recolha não informado", detail: "O entregador está a dirigir-se ao ponto de recolha." };
  }
  if (status === "encomenda_recolhida" || status === "em_transito") {
    return { title: "Em trânsito para o destino", address: destination || "Destino não informado", detail: "A encomenda já foi recolhida e está no percurso para o destinatário." };
  }
  if (status === "chegou_ao_destino") {
    return { title: "No local de entrega", address: destination || "Destino não informado", detail: "A encomenda chegou ao destino e aguarda a conclusão da entrega." };
  }
  if (status === "entregue") {
    return { title: "Entrega concluída", address: destination || "Destino não informado", detail: "A encomenda foi entregue neste local." };
  }
  if (status === "cancelada") {
    return { title: "Entrega cancelada", address: "Operação encerrada", detail: "A encomenda deixou de estar em circulação." };
  }
  return { title: "Falha na entrega", address: destination || pickup || "Local não disponível", detail: "Verifica a observação operacional e o histórico para saber onde ocorreu a falha." };
}

export function ExpressAdminPanel() {
  const runSaveSettings = useServerFn(adminSaveExpressSettings);
  const runUpdate = useServerFn(adminUpdateExpressDelivery);
  const [selectedId,setSelectedId]=useState<string|null>(null);
  const [statusFilter,setStatusFilter]=useState("");
  const [typeFilter,setTypeFilter]=useState("");
  const [search,setSearch]=useState("");
  const [busy,setBusy]=useState(false);
  const [note,setNote]=useState("");
  const [receivedBy,setReceivedBy]=useState("");
  const [driverId,setDriverId]=useState("");
  const [basePrice,setBasePrice]=useState("");
  const [discount,setDiscount]=useState("0");
  const [additionalFee,setAdditionalFee]=useState("");
  const [newZone,setNewZone]=useState("");
  const [newZoneFee,setNewZoneFee]=useState("");

  const deliveries=useQuery({queryKey:["admin-express-deliveries"],queryFn:async()=>{
    const {data,error}=await (supabase.from("express_deliveries") as any).select("*").order("created_at",{ascending:false}).limit(500);
    if(error)throw error; return data??[];
  }});
  const settings=useQuery({queryKey:["express-settings"],queryFn:async()=>{
    const {data,error}=await (supabase.from("express_settings") as any).select("*").eq("id",true).single();
    if(error)throw error; return data;
  }});
  const zones=useQuery({queryKey:["express-zones-admin"],queryFn:async()=>{
    const {data,error}=await (supabase.from("express_zones") as any).select("*").order("name");
    if(error)throw error; return data??[];
  }});
  const drivers=useQuery({queryKey:["express-drivers"],queryFn:async()=>{
    const {data,error}=await (supabase.from("express_drivers") as any).select("*").order("full_name");
    if(error)throw error; return data??[];
  }});
  const sellers=useQuery({queryKey:["express-sellers"],queryFn:async()=>{
    const {data,error}=await supabase.from("sellers").select("id,full_name,store_name").limit(500);
    if(error)throw error; return data??[];
  }});
  const history=useQuery({queryKey:["express-history",selectedId],enabled:!!selectedId,queryFn:async()=>{
    const {data,error}=await (supabase.from("express_delivery_status_history") as any).select("*").eq("delivery_id",selectedId!).order("created_at",{ascending:true});
    if(error)throw error; return data??[];
  }});

  useEffect(()=>{ if(settings.data){setBasePrice(settings.data.base_price==null?"":String(settings.data.base_price));setDiscount(String(settings.data.marketplace_discount_percent??0));setAdditionalFee(String(settings.data.additional_fee??0));}},[settings.data]);

  const filtered=(deliveries.data??[]).filter((d:any)=>{
    if(statusFilter&&d.delivery_status!==statusFilter)return false;
    if(typeFilter&&d.delivery_type!==typeFilter)return false;
    if(search){
      const q=search.toLowerCase();
      return [d.tracking_code,d.sale_id,d.sender_name,d.recipient_name,d.pickup_address,d.delivery_address].some(v=>String(v??"").toLowerCase().includes(q));
    }
    return true;
  });
  const selected=(deliveries.data??[]).find((d:any)=>d.id===selectedId)??null;
  const sellerName=(id:string|null)=>{const s=(sellers.data??[]).find((x:any)=>x.id===id);return s?.store_name||s?.full_name||"—";};
  const todayStart=new Date(); todayStart.setHours(0,0,0,0);
  const counts={
    total:(deliveries.data??[]).filter((d:any)=>new Date(d.created_at)>=todayStart).length,
    pending:(deliveries.data??[]).filter((d:any)=>!["entregue","cancelada","falha_entrega"].includes(d.delivery_status)).length,
    inTransit:(deliveries.data??[]).filter((d:any)=>["encomenda_recolhida","em_transito","chegou_ao_destino"].includes(d.delivery_status)).length,
    completed:(deliveries.data??[]).filter((d:any)=>d.delivery_status==="entregue").length,
    external:(deliveries.data??[]).filter((d:any)=>d.delivery_type==="external").length,
    marketplace:(deliveries.data??[]).filter((d:any)=>d.delivery_type==="marketplace").length,
    revenue:(deliveries.data??[]).reduce((sum:number,d:any)=>sum+Number(d.total_price||0),0),
  };

  async function saveSettings(e:FormEvent){
    e.preventDefault();setBusy(true);
    try{
      await runSaveSettings({data:{basePrice:basePrice.trim()?Number(basePrice):null,marketplaceDiscountPercent:Number(discount||0),additionalFee:Number(additionalFee||0)}});
      await settings.refetch();toast.success("Definições do Express guardadas.");
    }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível guardar as definições.");}
    finally{setBusy(false);}
  }
  async function saveZone(id:string,fee:string,active:boolean){
    try{
      const {error}=await (supabase.from("express_zones") as any).update({delivery_fee:Number(fee||0),active,updated_at:new Date().toISOString()}).eq("id",id);
      if(error)throw error; await zones.refetch();toast.success("Zona atualizada.");
    }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível atualizar a zona.");}
  }
  async function addZone(e:FormEvent){
    e.preventDefault(); if(newZone.trim().length<2)return;
    try{
      const {error}=await (supabase.from("express_zones") as any).insert({name:newZone.trim(),description:"",delivery_fee:Number(newZoneFee||0),active:true});
      if(error)throw error; setNewZone("");setNewZoneFee("");await zones.refetch();toast.success("Zona criada.");
    }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível criar a zona.");}
  }
  async function updateStatus(){
    if(!selected)return;
    setBusy(true);
    try{
      await runUpdate({data:{deliveryId:selected.id,status:selected.delivery_status,driverId:driverId||null,note,recipientReceivedBy:receivedBy}});
      await Promise.all([deliveries.refetch(),history.refetch()]);toast.success("Entrega atualizada.");
    }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível atualizar a entrega.");}
    finally{setBusy(false);}
  }
  async function setStatus(next:string){
    if(!selected)return;
    setBusy(true);
    try{
      await runUpdate({data:{deliveryId:selected.id,status:next as any,driverId:driverId||selected.assigned_driver_id||null,note,recipientReceivedBy:receivedBy}});
      await Promise.all([deliveries.refetch(),history.refetch()]);toast.success("Estado atualizado.");
    }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível alterar o estado.");}
    finally{setBusy(false);}
  }

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Logística própria</p><h2 className="mt-1 font-display text-2xl font-black">Bazar do Bié Express</h2><p className="mt-1 text-sm text-muted-foreground">Todas as entregas ficam no mesmo painel administrativo do Bazar.</p></div>
      <Truck className="h-12 w-12 text-primary/20"/>
    </div>

    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[
        ["Entregas de hoje",counts.total,ClipboardList],
        ["Pendentes",counts.pending,Activity],
        ["Em andamento",counts.inTransit,Truck],
        ["Concluídas",counts.completed,CheckCircle2],
      ].map(([label,value,Icon]:any)=><div key={label} className="rounded-2xl border border-border bg-card p-4 shadow-sm"><Icon className="h-5 w-5 text-primary"/><p className="mt-3 text-xs text-muted-foreground">{label}</p><p className="font-display text-2xl font-black">{value}</p></div>)}
    </div>

    <div className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-2xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">Marketplace</p><p className="mt-1 font-display text-2xl font-black">{counts.marketplace}</p></div>
      <div className="rounded-2xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">Externas</p><p className="mt-1 font-display text-2xl font-black">{counts.external}</p></div>
      <div className="rounded-2xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">Receita registada</p><p className="mt-1 font-display text-2xl font-black">{formatKz(counts.revenue)}</p></div>
    </div>

    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex items-center gap-2"><Settings2 className="h-5 w-5 text-primary"/><h3 className="font-display text-lg font-black">Configuração do Express</h3></div>
      <form onSubmit={saveSettings} className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="space-y-1 text-sm font-semibold">Preço base (Kz)<input type="number" min="0" step="1" value={basePrice} onChange={e=>setBasePrice(e.target.value)} className={input} placeholder="Definir pelo administrador"/></label>
        <label className="space-y-1 text-sm font-semibold">Desconto marketplace (%)<input type="number" min="0" max="100" step="0.01" value={discount} onChange={e=>setDiscount(e.target.value)} className={input}/></label>
        <label className="space-y-1 text-sm font-semibold">Taxa adicional (Kz)<input type="number" min="0" step="1" value={additionalFee} onChange={e=>setAdditionalFee(e.target.value)} className={input}/></label>
        <div className="sm:col-span-3 flex items-center justify-between gap-3 rounded-xl bg-secondary/50 p-3"><p className="text-xs text-muted-foreground">Sem preço base configurado, o sistema recusa novas solicitações. Isto evita criar preços fictícios.</p><button disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"><Save className="h-4 w-4"/> Guardar</button></div>
      </form>
    </section>

    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex items-center gap-2"><MapPin className="h-5 w-5 text-primary"/><h3 className="font-display text-lg font-black">Zonas</h3></div>
      <div className="mt-4 space-y-2">
        {(zones.data??[]).map((z:any)=><div key={z.id} className="grid gap-2 rounded-xl border border-border p-3 sm:grid-cols-[1fr_160px_auto] sm:items-center"><div><p className="font-semibold">{z.name}</p><p className="text-xs text-muted-foreground">{z.description||"Zona configurável"}</p></div><input type="number" min="0" step="1" defaultValue={z.delivery_fee} className={input} id={`zone-fee-${z.id}`}/><div className="flex gap-2"><button onClick={()=>{const el=document.getElementById(`zone-fee-${z.id}`) as HTMLInputElement|null;void saveZone(z.id,el?.value??"0",z.active)}} className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-xs font-bold"><Save className="h-4 w-4"/> Guardar</button><button onClick={()=>void saveZone(z.id,String(z.delivery_fee),!z.active)} className={`rounded-xl px-3 py-2 text-xs font-bold ${z.active?"bg-emerald-50 text-emerald-700":"bg-secondary text-muted-foreground"}`}>{z.active?"Ativa":"Inativa"}</button></div></div>)}
      </div>
      <form onSubmit={addZone} className="mt-3 grid gap-2 sm:grid-cols-[1fr_180px_auto]"><input value={newZone} onChange={e=>setNewZone(e.target.value)} className={input} placeholder="Nova zona"/><input value={newZoneFee} onChange={e=>setNewZoneFee(e.target.value)} type="number" min="0" step="1" className={input} placeholder="Taxa (Kz)"/><button className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"><Plus className="h-4 w-4"/> Adicionar</button></form>
    </section>

    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap gap-2">
        <input value={search} onChange={e=>setSearch(e.target.value)} className={input+" sm:max-w-xs"} placeholder="Pesquisar código, pessoa ou morada"/>
        <select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)} className={input+" sm:max-w-xs"}><option value="">Todos os estados</option>{statuses.map(([k,l])=><option key={k} value={k}>{l}</option>)}</select>
        <select value={typeFilter} onChange={e=>setTypeFilter(e.target.value)} className={input+" sm:max-w-xs"}><option value="">Todos os tipos</option><option value="marketplace">Venda do Bazar</option><option value="external">Entrega externa</option></select>
      </div>
      <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[900px] text-left text-sm"><thead><tr className="border-b border-border text-xs text-muted-foreground"><th className="p-2">Código</th><th className="p-2">Tipo</th><th className="p-2">Remetente</th><th className="p-2">Destinatário</th><th className="p-2">Valor</th><th className="p-2">Estado</th><th className="p-2">Data</th></tr></thead><tbody>{filtered.map((d:any)=><tr key={d.id} onClick={()=>{setSelectedId(d.id);setDriverId(d.assigned_driver_id??"");setNote(d.operational_note??"");setReceivedBy(d.recipient_received_by??"");}} className="cursor-pointer border-b border-border/70 hover:bg-secondary/50"><td className="p-2 font-bold text-primary">{d.tracking_code}</td><td className="p-2">{d.delivery_type==="marketplace"?"Venda do Bazar":"Externa"}</td><td className="p-2">{d.sender_name}<span className="block text-[11px] text-muted-foreground">{d.delivery_type==="marketplace"?sellerName(d.seller_id):""}</span></td><td className="p-2">{d.recipient_name}</td><td className="p-2">{formatKz(d.total_price)}</td><td className="p-2"><span className="rounded-full bg-secondary px-2 py-1 text-[11px] font-semibold">{labelStatus(d.delivery_status)}</span></td><td className="p-2 text-xs text-muted-foreground">{formatDate(d.created_at)}</td></tr>)}</tbody></table>{!filtered.length&&<p className="p-6 text-center text-sm text-muted-foreground">Nenhuma entrega encontrada.</p>}</div>
    </section>

    {selected && <section className="rounded-2xl border border-primary/20 bg-card p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-wide text-muted-foreground">Detalhes da entrega</p><h3 className="mt-1 font-display text-xl font-black">{selected.tracking_code}</h3></div><button onClick={()=>setSelectedId(null)} className="rounded-xl border border-border p-2"><XCircle className="h-5 w-5"/></button></div>
      <div className="mt-4 rounded-2xl border border-primary/25 bg-primary/5 p-4">
        <div className="flex items-start gap-3">
          <MapPinned className="mt-0.5 h-5 w-5 shrink-0 text-primary"/>
          <div>
            <p className="font-display text-lg font-black">Localização atual da encomenda</p>
            <p className="mt-2 text-sm font-bold">{getCurrentDeliveryPosition(selected).title}</p>
            <p className="mt-1 text-sm">{getCurrentDeliveryPosition(selected).address}</p>
            <p className="mt-1 text-xs text-muted-foreground">{getCurrentDeliveryPosition(selected).detail}</p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-background p-3"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">Estado</p><p className="mt-1 font-bold">{labelStatus(selected.delivery_status)}</p></div>
          <div className="rounded-xl bg-background p-3"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">Entregador</p><p className="mt-1 font-bold">{(drivers.data??[]).find((d:any)=>d.id===selected.assigned_driver_id)?.full_name || "Não atribuído"}</p></div>
          <div className="rounded-xl bg-background p-3"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">Última atualização</p><p className="mt-1 font-bold">{formatDate(selected.updated_at||selected.created_at)}</p></div>
        </div>
        <p className="mt-3 text-[11px] leading-5 text-muted-foreground">Esta é a localização operacional conhecida pelo Express com base no estado e nos endereços registados. Não é uma posição GPS em tempo real.</p>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="space-y-2 rounded-xl border border-border p-4"><p className="font-bold">Remetente</p><p className="text-sm">{selected.sender_name} · {selected.sender_phone}</p><p className="text-sm">{selected.pickup_address}</p><p className="text-xs text-muted-foreground">{selected.pickup_reference}</p></div>
        <div className="space-y-2 rounded-xl border border-border p-4"><p className="font-bold">Destinatário</p><p className="text-sm">{selected.recipient_name} · {selected.recipient_phone}</p><p className="text-sm">{selected.delivery_address}</p><p className="text-xs text-muted-foreground">{selected.delivery_reference}</p></div>
        <div className="rounded-xl border border-border p-4"><p className="font-bold">Encomenda</p><p className="mt-2 text-sm">{selected.package_description||selected.package_type} · {selected.package_quantity} unidade(s)</p><p className="text-xs text-muted-foreground">Peso: {selected.package_weight||"—"} · Tamanho: {selected.package_size||"—"}</p><p className="mt-2 text-sm">Pedido/venda: {selected.sale_id||"Entrega externa"}</p></div>
        <div className="rounded-xl border border-border p-4"><p className="font-bold">Financeiro</p><p className="mt-2 text-sm">Base: {formatKz(selected.base_price)} · Zona: {formatKz(selected.zone_fee)}</p><p className="text-sm">Desconto: {formatKz(selected.discount_amount)} · Total: <b>{formatKz(selected.total_price)}</b></p><p className="text-xs text-muted-foreground">Pagamento: {selected.payment_status}</p></div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm font-semibold">Estado<select value={selected.delivery_status} onChange={e=>{const value=e.target.value;setStatus(value)}} disabled={busy} className={input}>{statuses.map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></label><label className="space-y-1 text-sm font-semibold">Entregador<select value={driverId} onChange={e=>setDriverId(e.target.value)} className={input}><option value="">Sem entregador atribuído</option>{(drivers.data??[]).map((d:any)=><option key={d.id} value={d.id}>{d.full_name} · {d.phone}</option>)}</select></label><label className="space-y-1 text-sm font-semibold sm:col-span-2">Observação operacional<textarea value={note} onChange={e=>setNote(e.target.value)} className="min-h-20 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"/></label><label className="space-y-1 text-sm font-semibold">Quem recebeu<input value={receivedBy} onChange={e=>setReceivedBy(e.target.value)} className={input} placeholder="Preencher quando entregue"/></label><div className="flex items-end"><button onClick={()=>void updateStatus()} disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground"><Save className="h-4 w-4"/> Guardar operação</button></div></div>
      <div className="mt-5 rounded-2xl border border-border p-4">
        <div className="flex items-center justify-between gap-3"><p className="font-bold">Percurso da encomenda</p><span className="text-xs text-muted-foreground">{labelStatus(selected.delivery_status)}</span></div>
        <div className="mt-4 grid gap-2 md:grid-cols-3">
          {normalTrackingStatuses.map(([key,label],index)=>{
            const currentIndex=normalTrackingStatuses.findIndex(([k])=>k===selected.delivery_status);
            const reached=currentIndex>=0 && index<=currentIndex;
            const isCurrent=key===selected.delivery_status;
            const event=(history.data??[]).find((h:any)=>h.new_status===key);
            return <div key={key} className={`rounded-xl border p-3 ${isCurrent?"border-primary bg-primary/5":reached?"border-border bg-secondary/40":"border-border/60 bg-background"}`}>
              <div className="flex items-center gap-2"><span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-black ${isCurrent?"bg-primary text-primary-foreground":reached?"bg-primary/15 text-primary":"bg-secondary text-muted-foreground"}`}>{index+1}</span><p className="text-sm font-bold">{label}</p></div>
              {isCurrent&&<p className="mt-2 text-xs font-semibold text-primary">Encontra-se aqui agora.</p>}
              {event&&<p className="mt-1 text-[11px] text-muted-foreground">{formatDate(event.created_at)}</p>}
            </div>;
          })}
        </div>
        {["cancelada","falha_entrega"].includes(selected.delivery_status)&&<div className="mt-3 rounded-xl border border-destructive/20 bg-destructive/5 p-3 text-sm"><b>{labelStatus(selected.delivery_status)}</b> — consulta o histórico e a observação operacional para saber o que aconteceu.</div>}
      </div>

      <div className="mt-5"><p className="font-bold">Histórico</p><div className="mt-2 space-y-2">{(history.data??[]).map((h:any)=><div key={h.id} className="rounded-xl bg-secondary/50 p-3 text-sm"><b>{labelStatus(h.new_status)}</b><span className="ml-2 text-xs text-muted-foreground">{formatDate(h.created_at)}</span>{h.note&&<p className="mt-1 text-xs text-muted-foreground">{h.note}</p>}</div>)}</div></div>
    </section>}
  </div>;
}
