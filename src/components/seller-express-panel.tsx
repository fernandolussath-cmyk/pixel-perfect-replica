import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CheckCircle2, Package, Truck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { formatDate, formatKz } from "@/lib/format";
import { useMunicipalities } from "@/lib/queries";
import { ProvinceMunicipalitySelect } from "@/components/ProvinceMunicipalitySelect";

const input = "h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-primary";
const statusLabel:Record<string,string> = {
  solicitacao_recebida:"Solicitação recebida",aguardando_confirmacao:"Aguardando confirmação",confirmada:"Confirmada",
  aguardando_recolha:"Aguardando recolha",em_recolha:"Em recolha",encomenda_recolhida:"Encomenda recolhida",
  em_transito:"Em trânsito",chegou_ao_destino:"Chegou ao destino",entregue:"Entregue",cancelada:"Cancelada",falha_entrega:"Falha na entrega",
};

export function SellerExpressPanel({ seller }: { seller: { id:string; full_name:string; store_name:string|null; phone:string; address:string } }) {
  const [openSale,setOpenSale]=useState<string|null>(null);
  const [pickupAddress,setPickupAddress]=useState(seller.address||"");
  const [pickupReference,setPickupReference]=useState("");
  const [destinationZone,setDestinationZone]=useState("");
  const [originZone,setOriginZone]=useState("");
  const [originProvince,setOriginProvince]=useState("");
  const [destinationProvince,setDestinationProvince]=useState("");
  const [originMunicipality,setOriginMunicipality]=useState("");
  const [destinationMunicipality,setDestinationMunicipality]=useState("");
  const { data: municipalities } = useMunicipalities();
  const [paymentMethod,setPaymentMethod]=useState("Pagamento no ato da entrega");
  const [notes,setNotes]=useState("");
  const [busy,setBusy]=useState(false);

  const sales=useQuery({queryKey:["seller-express-sales",seller.id],queryFn:async()=>{
    const {data,error}=await (supabase.from("sales") as any).select("id,product_id,buyer_name,buyer_phone,buyer_address,public_landmarks,amount,quantity,sold_at,status,products(name)").eq("seller_id",seller.id).order("sold_at",{ascending:false}).limit(200);
    if(error)throw error; return data??[];
  }});
  const deliveries=useQuery({queryKey:["seller-express-deliveries",seller.id],queryFn:async()=>{
    const {data,error}=await (supabase.from("express_deliveries") as any).select("id,tracking_code,sale_id,delivery_status,total_price,discount_amount,created_at").eq("seller_id",seller.id).order("created_at",{ascending:false}).limit(200);
    if(error)throw error; return data??[];
  }});
  const zones=useQuery({queryKey:["seller-express-zones"],queryFn:async()=>{
    const {data,error}=await (supabase.from("express_zones") as any).select("id,name,delivery_fee,province,municipality").eq("active",true).order("name");
    if(error)throw error; return data??[];
  }});

  const deliveryBySale=new Map<string,any>();
  for(const d of (deliveries.data??[])){
    const current=deliveryBySale.get(d.sale_id);
    if(!current || new Date(d.created_at)>new Date(current.created_at)) deliveryBySale.set(d.sale_id,d);
  }
  const eligible=(sales.data??[]).filter((sale:any)=>{
    const d=deliveryBySale.get(sale.id);
    return !d || ["cancelada","falha_entrega"].includes(d.delivery_status);
  });

  function open(sale:any){
    setOpenSale(sale.id);setPickupAddress(seller.address||"");setPickupReference("");setNotes("");
  }
  async function request(saleId:string){
    if(!originZone||!destinationZone||!pickupAddress.trim()){toast.error("Indica a morada e selecciona a província e o município de recolha e destino.");return;}
    setBusy(true);
    try{
      const { data, error } = await (supabase as any).rpc("create_marketplace_express_delivery", {
        _sale_id: saleId,
        _pickup_address: pickupAddress.trim(),
        _pickup_reference: pickupReference.trim(),
        _notes: notes.trim(),
        _destination_zone_id: destinationZone,
        _origin_zone_id: originZone || null,
        _payment_method: paymentMethod,
      });
      if (error) throw new Error(error.message);
      const result=Array.isArray(data) ? data[0] : data;
      if (!result?.tracking_code) throw new Error("A solicitação foi criada sem código de rastreio.");
      toast.success(`Entrega solicitada: ${result.tracking_code}`);
      setOpenSale(null);await Promise.all([sales.refetch(),deliveries.refetch()]);
    }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível solicitar o Express.");}
    finally{setBusy(false);}
  }

  return <section className="rounded-2xl border border-primary/25 bg-gradient-to-br from-primary/5 via-card to-card p-5">
    <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Logística oficial</p><h2 className="mt-1 flex items-center gap-2 font-display text-xl font-black"><Truck className="h-5 w-5"/> Bazar do Bié Express</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">Depois de confirmares uma venda, solicita aqui a recolha. Os dados do comprador são aproveitados automaticamente.</p></div></div>
    <div className="mt-4 space-y-3">
      {(deliveries.data??[]).slice(0,5).map((d:any)=><div key={d.id} className="rounded-xl border border-border bg-background p-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-bold text-primary">{d.tracking_code}</p><p className="text-xs text-muted-foreground">{formatDate(d.created_at)} · {statusLabel[d.delivery_status]||d.delivery_status}</p></div><span className="font-bold">{formatKz(d.total_price)}</span></div></div>)}
      {!deliveries.data?.length&&<p className="text-sm text-muted-foreground">Ainda não tens entregas Express.</p>}
    </div>
    <div className="mt-5 border-t border-border pt-5">
      <div className="flex items-center gap-2"><Package className="h-5 w-5 text-primary"/><h3 className="font-display font-black">Vendas prontas para entrega</h3></div>
      <div className="mt-3 space-y-3">
        {eligible.map((sale:any)=><div key={sale.id} className="rounded-xl border border-border bg-background p-4">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-bold">{sale.products?.name||"Produto"}</p><p className="mt-1 text-xs text-muted-foreground">Pedido/venda {sale.id} · {sale.quantity} unidade(s) · {formatKz(sale.amount)}</p><p className="mt-1 text-sm">{sale.buyer_name} · {sale.buyer_phone||"Sem telefone"} · {sale.buyer_address||"Sem morada"}</p></div><button onClick={()=>open(sale)} className="inline-flex items-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground"><Truck className="h-4 w-4"/> Solicitar entrega</button></div>
          {openSale===sale.id&&<div className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-semibold sm:col-span-2">Local onde a encomenda será recolhida<input value={pickupAddress} onChange={e=>setPickupAddress(e.target.value)} className={input}/></label>
            <label className="space-y-1 text-sm font-semibold">Ponto de referência<input value={pickupReference} onChange={e=>setPickupReference(e.target.value)} className={input}/></label>
            <div><ProvinceMunicipalitySelect municipalities={municipalities??[]} value={originMunicipality} onChange={value=>{setOriginMunicipality(value);const zone=(zones.data??[]).find((z:any)=>z.province===originProvince&&z.municipality===value);setOriginZone(zone?.id||"");}} onProvinceChange={value=>{setOriginProvince(value);setOriginMunicipality("");setOriginZone("");}} className={input} provinceLabel="Província de recolha" municipalityLabel="Município de recolha"/></div>
            <div><ProvinceMunicipalitySelect municipalities={municipalities??[]} value={destinationMunicipality} onChange={value=>{setDestinationMunicipality(value);const zone=(zones.data??[]).find((z:any)=>z.province===destinationProvince&&z.municipality===value);setDestinationZone(zone?.id||"");}} onProvinceChange={value=>{setDestinationProvince(value);setDestinationMunicipality("");setDestinationZone("");}} className={input} provinceLabel="Província de destino" municipalityLabel="Município de destino"/></div>
            <label className="space-y-1 text-sm font-semibold">Pagamento<select value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)} className={input}><option>Pagamento no ato da entrega</option><option>Outro</option></select></label>
            <label className="space-y-1 text-sm font-semibold sm:col-span-2">Observações<textarea value={notes} onChange={e=>setNotes(e.target.value)} className="min-h-20 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm" placeholder="Instruções para recolha ou entrega"/></label>
            <div className="sm:col-span-2 rounded-xl bg-primary/5 p-3 text-xs leading-5 text-muted-foreground"><CheckCircle2 className="mr-1 inline h-4 w-4 text-primary"/> Destino automático: <b>{sale.buyer_name}</b>, {sale.buyer_phone||"telefone não informado"}, {sale.buyer_address||"morada não informada"}. O comprador não precisa abrir uma segunda solicitação.</div>
            <div className="flex gap-2 sm:col-span-2"><button onClick={()=>void request(sale.id)} disabled={busy} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground">{busy?"A solicitar…":"Solicitar Bazar do Bié Express"}</button><button onClick={()=>setOpenSale(null)} className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold">Cancelar</button></div>
          </div>}
        </div>)}
        {!eligible.length&&<p className="rounded-xl bg-secondary/60 p-4 text-sm text-muted-foreground">Não existem vendas confirmadas sem uma entrega Express ativa.</p>}
      </div>
    </div>
  </section>;
}
