import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { ClipboardCheck, MapPin, Package, Search, Truck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createExternalExpressDelivery } from "@/lib/express.functions";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { formatKz } from "@/lib/format";
import { useMunicipalities } from "@/lib/queries";
import { ProvinceMunicipalitySelect } from "@/components/ProvinceMunicipalitySelect";
import { seoHead } from "@/lib/seo";

const input="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary";

const statusLabels:Record<string,string>={
  solicitacao_recebida:"Solicitação recebida",aguardando_confirmacao:"Aguardando confirmação",confirmada:"Confirmada",
  aguardando_recolha:"Aguardando recolha",em_recolha:"Em recolha",encomenda_recolhida:"Encomenda recolhida",
  em_transito:"Em trânsito",chegou_ao_destino:"Chegou ao destino",entregue:"Entregue",cancelada:"Cancelada",falha_entrega:"Falha na entrega",
};

export const Route=createFileRoute("/express")({
  head:()=>seoHead({
    path:"/express",
    title:"Bazar do Bié Express — Entregas em Angola",
    description:"Serviço oficial de logística e entregas do Bazar do Bié. Entregas de compras do marketplace e envios externos.",
  }),
  component:ExpressPage,
});

function ExpressPage(){
  const runCreate=useServerFn(createExternalExpressDelivery);
  const { data: municipalities } = useMunicipalities();
  const [senderName,setSenderName]=useState("");
  const [senderPhone,setSenderPhone]=useState("");
  const [pickupAddress,setPickupAddress]=useState("");
  const [pickupReference,setPickupReference]=useState("");
  const [recipientName,setRecipientName]=useState("");
  const [recipientPhone,setRecipientPhone]=useState("");
  const [deliveryAddress,setDeliveryAddress]=useState("");
  const [deliveryReference,setDeliveryReference]=useState("");
  const [packageType,setPackageType]=useState("Encomenda");
  const [packageDescription,setPackageDescription]=useState("");
  const [packageQuantity,setPackageQuantity]=useState("1");
  const [packageWeight,setPackageWeight]=useState("");
  const [packageSize,setPackageSize]=useState("");
  const [notes,setNotes]=useState("");
  const [originZone,setOriginZone]=useState("");
  const [destinationZone,setDestinationZone]=useState("");
  const [originProvince,setOriginProvince]=useState("");
  const [destinationProvince,setDestinationProvince]=useState("");
  const [originMunicipality,setOriginMunicipality]=useState("");
  const [destinationMunicipality,setDestinationMunicipality]=useState("");
  const [tracking,setTracking]=useState("");
  const [trackingResult,setTrackingResult]=useState<any>(null);
  const [busy,setBusy]=useState(false);
  const [trackingBusy,setTrackingBusy]=useState(false);

  const zones=useQuery({queryKey:["express-zones"],queryFn:async()=>{
    const {data,error}=await (supabase.from("express_zones") as any).select("id,name,delivery_fee,province,municipality").eq("active",true).order("name");
    if(error)throw error;return data??[];
  }});
  const settings=useQuery({queryKey:["express-public-settings"],queryFn:async()=>{
    const {data,error}=await (supabase.from("express_settings") as any).select("base_price,additional_fee,marketplace_discount_percent").eq("id",true).maybeSingle();
    if(error)throw error;return data;
  }});

  async function submit(e:FormEvent){
    e.preventDefault();
    if(!originZone){toast.error("Seleciona a província e o município de recolha.");return;}if(!destinationZone){toast.error("Seleciona a província e o município de destino.");return;}
    setBusy(true);
    try{
      const result=await runCreate({data:{
        senderName,senderPhone,pickupAddress,pickupReference,recipientName,recipientPhone,deliveryAddress,deliveryReference,
        packageType,packageDescription,packageQuantity:Number(packageQuantity),packageWeight,packageSize,notes,
        destinationZoneId:destinationZone,originZoneId:originZone||null,paymentMethod:"Pagamento no ato da entrega",
      }});
      toast.success(`Solicitação criada: ${result.tracking_code}`);
      setTracking(result.tracking_code);setTrackingResult({tracking_code:result.tracking_code,delivery_status:"solicitacao_recebida",total_price:result.total_price});
    }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível criar a solicitação.");}
    finally{setBusy(false);}
  }

  async function track(e?:FormEvent){
    e?.preventDefault();
    if(!tracking.trim()){return;}
    setTrackingBusy(true);
    try{
      const {data,error}=await (supabase as any).rpc("express_tracking",{_tracking_code:tracking.trim()});
      if(error)throw error;
      const row=Array.isArray(data)?data[0]:data;
      if(!row)throw new Error("Encomenda não encontrada.");
      setTrackingResult(row);
    }catch(e){setTrackingResult(null);toast.error(e instanceof Error?e.message:"Não foi possível consultar a encomenda.");}
    finally{setTrackingBusy(false);}
  }

  const base=Number(settings.data?.base_price||0);
  const zone=(zones.data??[]).find((z:any)=>z.id===destinationZone);
  const estimated=base+Number(zone?.delivery_fee||0)+Number(settings.data?.additional_fee||0);

  return <div className="min-h-screen bg-background">
    <SiteHeader/>
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:py-8">
      <section className="overflow-hidden rounded-3xl border border-primary/15 bg-gradient-to-br from-primary/10 via-card to-card p-6 sm:p-10">
        <div className="max-w-3xl"><p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">Serviço oficial de logística</p><h1 className="mt-2 flex items-center gap-3 font-display text-3xl font-black sm:text-5xl"><Truck className="h-9 w-9 sm:h-11 sm:w-11"/> Bazar do Bié Express</h1><p className="mt-3 text-lg text-muted-foreground">Entregas e recolhas em todas as províncias de Angola, mediante confirmação operacional.</p><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">O Express pertence ao Bazar do Bié. Para uma compra do marketplace, o vendedor solicita a entrega; para um envio externo, o remetente pode solicitar diretamente.</p></div>
        <div className="mt-6 grid gap-3 sm:grid-cols-2"><a href="#envio-externo" className="rounded-2xl border border-border bg-background p-4"><Package className="h-6 w-6 text-primary"/><p className="mt-2 font-bold">Envio externo</p><p className="mt-1 text-sm text-muted-foreground">Enviar uma encomenda que não foi comprada no Bazar.</p></a><a href="#acompanhar" className="rounded-2xl border border-border bg-background p-4"><Search className="h-6 w-6 text-primary"/><p className="mt-2 font-bold">Acompanhar encomenda</p><p className="mt-1 text-sm text-muted-foreground">Consulta o estado com o código BBE.</p></a></div>
      </section>

      <div className="rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900">Para um <b>envio externo</b>, não é necessário iniciar sessão. Preenche os dados da remessa e confirma a solicitação. O acompanhamento é feito pelo código BBE.</div>

      <section id="envio-externo" className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="flex items-center gap-2"><Package className="h-5 w-5 text-primary"/><h2 className="font-display text-xl font-black">Solicitar envio externo</h2></div>
        <p className="mt-1 text-sm text-muted-foreground">Preenche apenas os dados necessários. O preço é calculado pela configuração do Express. A disponibilidade e o valor final são confirmados pela equipa operacional.</p>
        <form onSubmit={submit} className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="space-y-3 rounded-2xl bg-secondary/40 p-4"><h3 className="font-bold">Remetente</h3><label className="space-y-1 text-sm font-semibold">Nome<input required value={senderName} onChange={e=>setSenderName(e.target.value)} className={input}/></label><label className="space-y-1 text-sm font-semibold">Telefone<input required value={senderPhone} onChange={e=>setSenderPhone(e.target.value)} className={input}/></label><label className="space-y-1 text-sm font-semibold">Local de recolha<input required value={pickupAddress} onChange={e=>setPickupAddress(e.target.value)} className={input}/></label><label className="space-y-1 text-sm font-semibold">Ponto de referência<input value={pickupReference} onChange={e=>setPickupReference(e.target.value)} className={input}/></label><div className="space-y-2"><ProvinceMunicipalitySelect municipalities={municipalities??[]} value={originMunicipality} onChange={value=>{setOriginMunicipality(value);const zone=(zones.data??[]).find((z:any)=>z.province===originProvince&&z.municipality===value);setOriginZone(zone?.id||"");}} onProvinceChange={value=>{setOriginProvince(value);setOriginMunicipality("");setOriginZone("");}} className={input} provinceLabel="Província de recolha" municipalityLabel="Município de recolha"/></div></div>
          <div className="space-y-3 rounded-2xl bg-secondary/40 p-4"><h3 className="font-bold">Destinatário</h3><label className="space-y-1 text-sm font-semibold">Nome<input required value={recipientName} onChange={e=>setRecipientName(e.target.value)} className={input}/></label><label className="space-y-1 text-sm font-semibold">Telefone<input required value={recipientPhone} onChange={e=>setRecipientPhone(e.target.value)} className={input}/></label><label className="space-y-1 text-sm font-semibold">Local de entrega<input required value={deliveryAddress} onChange={e=>setDeliveryAddress(e.target.value)} className={input}/></label><label className="space-y-1 text-sm font-semibold">Ponto de referência<input value={deliveryReference} onChange={e=>setDeliveryReference(e.target.value)} className={input}/></label><div className="space-y-2"><ProvinceMunicipalitySelect municipalities={municipalities??[]} value={destinationMunicipality} onChange={value=>{setDestinationMunicipality(value);const zone=(zones.data??[]).find((z:any)=>z.province===destinationProvince&&z.municipality===value);if(!zone){setDestinationZone("");toast.error("Esta localidade ainda não tem uma zona Express configurada.");}else setDestinationZone(zone.id);}} onProvinceChange={value=>{setDestinationProvince(value);setDestinationMunicipality("");setDestinationZone("");}} className={input} provinceLabel="Província de destino" municipalityLabel="Município de destino"/></div></div>
          <div className="rounded-2xl border border-border p-4 md:col-span-2"><h3 className="font-bold">Encomenda</h3><div className="mt-3 grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-sm font-semibold">Tipo<input value={packageType} onChange={e=>setPackageType(e.target.value)} className={input}/></label><label className="space-y-1 text-sm font-semibold">Quantidade<input required type="number" min="1" value={packageQuantity} onChange={e=>setPackageQuantity(e.target.value)} className={input}/></label><label className="space-y-1 text-sm font-semibold">Peso aproximado<input value={packageWeight} onChange={e=>setPackageWeight(e.target.value)} className={input} placeholder="Ex.: 2 kg"/></label><label className="space-y-1 text-sm font-semibold">Tamanho aproximado<input value={packageSize} onChange={e=>setPackageSize(e.target.value)} className={input} placeholder="Ex.: pequeno"/></label><label className="space-y-1 text-sm font-semibold sm:col-span-2">Descrição<textarea required value={packageDescription} onChange={e=>setPackageDescription(e.target.value)} className="min-h-20 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"/></label><label className="space-y-1 text-sm font-semibold sm:col-span-2">Observações<textarea value={notes} onChange={e=>setNotes(e.target.value)} className="min-h-20 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm"/></label></div></div>
          <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 md:col-span-2"><p className="font-bold">Resumo da entrega</p><div className="mt-2 grid gap-2 text-sm sm:grid-cols-3"><span>Preço base: <b>{settings.data?.base_price==null?"Ainda não configurado":formatKz(base)}</b></span><span>Zona: <b>{formatKz(Number(zone?.delivery_fee||0))}</b></span><span>Total estimado: <b>{settings.data?.base_price==null?"Aguardando configuração":formatKz(estimated)}</b></span></div><p className="mt-2 text-xs text-muted-foreground">Pagamento registado como pendente até existir uma integração de pagamento real. O sistema não simula pagamento.</p></div>
          <button disabled={busy} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground md:col-span-2">{busy?"A criar solicitação…":"Confirmar solicitação"}</button>
        </form>
      </section>

      <section id="acompanhar" className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="flex items-center gap-2"><ClipboardCheck className="h-5 w-5 text-primary"/><h2 className="font-display text-xl font-black">Acompanhar encomenda</h2></div>
        <form onSubmit={track} className="mt-4 flex flex-col gap-2 sm:flex-row"><input value={tracking} onChange={e=>setTracking(e.target.value)} className={input+" flex-1"} placeholder="Ex.: BBE-2026-000001"/><button disabled={trackingBusy} className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground"><Search className="h-4 w-4"/> {trackingBusy?"A consultar…":"Consultar"}</button></form>
        {trackingResult&&<div className="mt-4 rounded-2xl border border-primary/20 bg-primary/5 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="font-display text-lg font-black text-primary">{trackingResult.tracking_code}</p><span className="rounded-full bg-background px-3 py-1 text-xs font-bold">{statusLabels[trackingResult.delivery_status]||trackingResult.delivery_status}</span></div><div className="mt-3 grid gap-2 text-sm sm:grid-cols-2"><p><b>Origem:</b> {trackingResult.pickup_address}</p><p><b>Destino:</b> {trackingResult.delivery_address}</p><p><b>Data:</b> {new Date(trackingResult.created_at).toLocaleString("pt-AO")}</p><p><b>Última atualização:</b> {new Date(trackingResult.updated_at).toLocaleString("pt-AO")}</p></div><div className="mt-4"><p className="font-bold">Histórico</p><div className="mt-2 space-y-2">{((trackingResult.history??[]) as any[]).map((item:any)=><div key={item.created_at+item.status} className="flex gap-3 rounded-xl bg-background p-3 text-xs"><span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full bg-primary"/><div><b>{statusLabels[item.status]||item.status}</b><span className="ml-2 text-muted-foreground">{new Date(item.created_at).toLocaleString("pt-AO")}</span>{item.note&&<p className="mt-1 text-muted-foreground">{item.note}</p>}</div></div>)}</div></div></div>}
      </section>
    </main>
    <SiteFooter/>
  </div>;
}
