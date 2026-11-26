import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export function ProvinceAvailabilityAdmin() {
  const qc = useQueryClient();
  const provinces = useQuery({queryKey:["admin-province-availability"],queryFn:async()=>{
    const {data:municipalities,error:mErr}=await supabase.from("municipalities").select("province").eq("country","Angola").eq("active",true);
    if(mErr) throw mErr;
    const {data:settings,error}=await (supabase as any).from("province_availability").select("province,enabled,updated_at");
    if(error) throw error;
    const distinct=[...new Set((municipalities??[]).map((m:any)=>m.province))].sort((a,b)=>a.localeCompare(b,"pt"));
    const map=new Map((settings??[]).map((x:any)=>[x.province,x.enabled]));
    return distinct.map(province=>({province,enabled:map.has(province)?Boolean(map.get(province)):true}));
  }});
  async function setProvince(province:string,enabled:boolean){
    try{
      const {data:userData}=await supabase.auth.getUser();
      const {error}=await (supabase as any).from("province_availability").upsert({province,enabled,updated_at:new Date().toISOString(),updated_by:userData.user?.id},{onConflict:"province"});
      if(error) throw error;
      await qc.invalidateQueries({queryKey:["admin-province-availability"]});
      await qc.invalidateQueries({queryKey:["province-availability"]});
      toast.success(enabled?province+" reactivada para cadastros.":province+" desactivada para novos cadastros.");
    }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível alterar a disponibilidade.");}
  }
  return <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
    <div><h2 className="font-display text-xl font-black">Disponibilidade das províncias</h2><p className="mt-1 text-sm text-muted-foreground">Controla a disponibilidade para novos cadastros e selecção de localização nos formulários que utilizam o selector geográfico partilhado. Desactivar uma província não elimina nem altera contas e registos existentes.</p></div>
    {provinces.isLoading?<p className="text-sm text-muted-foreground">A carregar províncias…</p>:provinces.error?<p className="text-sm text-destructive">Não foi possível carregar. Verifica se a migração province_availability foi aplicada.</p>:<div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {(provinces.data??[]).map(p=><label key={p.province} className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"><span className="min-w-0"><span className="block font-semibold">{p.province}</span><span className={"text-xs "+(p.enabled?"text-emerald-700":"text-muted-foreground")}>{p.enabled?"Disponível":"Indisponível"}</span></span><input type="checkbox" aria-label={"Disponibilizar "+p.province} checked={p.enabled} onChange={e=>void setProvince(p.province,e.target.checked)} className="h-5 w-5 accent-primary"/></label>)}
    </div>}
  </section>;
}
