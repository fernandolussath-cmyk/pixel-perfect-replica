import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { getCompanyServicesAdminData, saveCompanyServiceCategory, saveCompanyService, setCompanyServiceRequestStatus } from "@/lib/company-services.functions";

const input="min-h-10 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm";
const statuses=[["novo_pedido","Novo pedido"],["em_analise","Em análise"],["orcamento_enviado","Orçamento enviado"],["aguardando_confirmacao","Aguardando confirmação"],["confirmado","Confirmado"],["em_execucao","Em execução"],["concluido","Concluído"],["cancelado","Cancelado"]];
const initialPricing=[{label:"Preço por execução",billing_unit:"execucao",amount:null,vehicle_type:null,wash_type:null}];
export function CompanyServicesAdminPanel(){
 const qc=useQueryClient();
 const runGet=useServerFn(getCompanyServicesAdminData),runCategory=useServerFn(saveCompanyServiceCategory),runService=useServerFn(saveCompanyService),runStatus=useServerFn(setCompanyServiceRequestStatus);
 const data=useQuery({queryKey:["admin-company-services"],queryFn:()=>runGet()});
 const [cat,setCat]=useState({name:"",slug:"",description:"",image_url:"",sort_order:"0"});
 const [svc,setSvc]=useState({title:"",slug:"",category_id:"",description:"",image_url:"",modalities:"Ao domicílio",pricing:JSON.stringify(initialPricing,null,2),sort_order:"0",custom_quote_required:false,price_display_enabled:true});
 const [busy,setBusy]=useState(false);
 async function saveCat(e:React.FormEvent){e.preventDefault();setBusy(true);try{await runCategory({data:{...cat,sort_order:Number(cat.sort_order),active:true}});setCat({name:"",slug:"",description:"",image_url:"",sort_order:"0"});await qc.invalidateQueries({queryKey:["admin-company-services"]});toast.success("Categoria guardada.");}catch(e){toast.error(e instanceof Error?e.message:"Falha ao guardar categoria.");}finally{setBusy(false);}}
 async function saveSvc(e:React.FormEvent){e.preventDefault();setBusy(true);try{const pricing=JSON.parse(svc.pricing);if(!Array.isArray(pricing))throw new Error("A configuração de preços tem de ser uma lista JSON.");await runService({data:{title:svc.title,slug:svc.slug,category_id:svc.category_id||null,description:svc.description,image_url:svc.image_url,modalities:svc.modalities.split("\n").map(x=>x.trim()).filter(Boolean),pricing_options:pricing,sort_order:Number(svc.sort_order),custom_quote_required:svc.custom_quote_required,price_display_enabled:svc.price_display_enabled,active:true}});setSvc({...svc,title:"",slug:"",description:"",image_url:"",modalities:"Ao domicílio",pricing:JSON.stringify(initialPricing,null,2)});await qc.invalidateQueries({queryKey:["admin-company-services"]});toast.success("Serviço guardado.");}catch(e){toast.error(e instanceof Error?e.message:"Falha ao guardar serviço.");}finally{setBusy(false);}}
 async function changeStatus(id:string,status:string){try{await runStatus({data:{requestId:id,status:status as any,note:"Estado atualizado no painel administrativo."}});await qc.invalidateQueries({queryKey:["admin-company-services"]});toast.success("Estado do pedido atualizado.");}catch(e){toast.error(e instanceof Error?e.message:"Falha ao atualizar pedido.");}}
 if(data.isLoading)return <p className="text-sm text-muted-foreground">A carregar gestão do Bazar do Bié Serviços…</p>;
 if(data.isError)return <p className="rounded-xl border border-destructive/30 p-4 text-sm">Não foi possível carregar os dados. Confirma se a migração Bazar do Bié Serviços foi aplicada.</p>;
 const d=data.data!;
 return <div className="space-y-8">
  <header><p className="text-xs font-bold uppercase tracking-widest text-primary">Divisão empresarial</p><h1 className="mt-1 font-display text-2xl font-black">Bazar do Bié Serviços</h1><p className="mt-1 text-sm text-muted-foreground">Gestão centralizada de catálogo, categorias, modalidades, preços e pedidos. Os preços só podem ser alterados por administradores.</p></header>
  <section className="grid gap-4 xl:grid-cols-2">
   <form onSubmit={saveCat} className="space-y-3 rounded-2xl border border-border bg-card p-4"><h2 className="font-display text-lg font-bold">Criar categoria</h2>
    <label className="block space-y-1 text-xs font-semibold">Nome<input required className={input} value={cat.name} onChange={e=>setCat({...cat,name:e.target.value})}/></label>
    <label className="block space-y-1 text-xs font-semibold">Slug (único)<input required pattern="[a-z0-9-]+" className={input} value={cat.slug} onChange={e=>setCat({...cat,slug:e.target.value})}/></label>
    <label className="block space-y-1 text-xs font-semibold">Descrição<textarea className={input} value={cat.description} onChange={e=>setCat({...cat,description:e.target.value})}/></label>
    <label className="block space-y-1 text-xs font-semibold">URL da fotografia<input type="url" className={input} value={cat.image_url} onChange={e=>setCat({...cat,image_url:e.target.value})}/></label>
    <button disabled={busy} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground">Guardar categoria</button>
   </form>
   <form onSubmit={saveSvc} className="space-y-3 rounded-2xl border border-border bg-card p-4"><h2 className="font-display text-lg font-bold">Criar serviço</h2>
    <label className="block space-y-1 text-xs font-semibold">Nome do serviço<input required className={input} value={svc.title} onChange={e=>setSvc({...svc,title:e.target.value})}/></label>
    <label className="block space-y-1 text-xs font-semibold">Slug<input required pattern="[a-z0-9-]+" className={input} value={svc.slug} onChange={e=>setSvc({...svc,slug:e.target.value})}/></label>
    <label className="block space-y-1 text-xs font-semibold">Categoria<select className={input} value={svc.category_id} onChange={e=>setSvc({...svc,category_id:e.target.value})}><option value="">Sem categoria</option>{d.categories.map((c:any)=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    <label className="block space-y-1 text-xs font-semibold">Descrição<textarea rows={3} className={input} value={svc.description} onChange={e=>setSvc({...svc,description:e.target.value})}/></label>
    <label className="block space-y-1 text-xs font-semibold">URL da fotografia<input type="url" className={input} value={svc.image_url} onChange={e=>setSvc({...svc,image_url:e.target.value})}/></label>
    <label className="block space-y-1 text-xs font-semibold">Modalidades (uma por linha)<textarea rows={2} className={input} value={svc.modalities} onChange={e=>setSvc({...svc,modalities:e.target.value})}/></label>
    <label className="block space-y-1 text-xs font-semibold">Opções de preços — JSON editável<textarea rows={7} spellCheck={false} className={input+" font-mono text-xs"} value={svc.pricing} onChange={e=>setSvc({...svc,pricing:e.target.value})}/><span className="block font-normal text-muted-foreground">billing_unit: fixo, hora, dia, semana, mes, execucao, a_partir ou orcamento. Para lavagem, use vehicle_type: carro ou motorizada e wash_type.</span></label>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={svc.price_display_enabled} onChange={e=>setSvc({...svc,price_display_enabled:e.target.checked})}/> Apresentar preços publicamente</label>
    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={svc.custom_quote_required} onChange={e=>setSvc({...svc,custom_quote_required:e.target.checked})}/> Exige orçamento personalizado</label>
    <button disabled={busy} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground">Guardar serviço</button>
   </form>
  </section>
  <section className="space-y-3"><h2 className="font-display text-xl font-black">Categorias ({d.categories.length})</h2><div className="grid gap-2 sm:grid-cols-2">{d.categories.map((c:any)=><div key={c.id} className="flex items-center gap-3 rounded-xl border border-border p-3">{c.image_url?<img src={c.image_url} className="h-12 w-12 rounded-lg object-cover"/>:<div className="h-12 w-12 rounded-lg bg-secondary"/>}<div className="min-w-0"><p className="font-semibold">{c.name}</p><p className="truncate text-xs text-muted-foreground">{c.slug} · {c.active?"Ativa":"Inativa"}</p></div></div>)}</div></section>
  <section className="space-y-3"><h2 className="font-display text-xl font-black">Serviços publicados ({d.services.length})</h2>{d.services.map((s:any)=><article key={s.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3">{s.image_url?<img src={s.image_url} className="h-16 w-20 rounded-lg object-cover"/>:<div className="h-16 w-20 rounded-lg bg-secondary"/>}<div className="min-w-0 flex-1"><p className="font-bold">{s.title}</p><p className="text-xs text-muted-foreground">{s.service_categories?.name??"Sem categoria"} · {s.active?"Ativo":"Desativado"} · {s.pricing_options?.length??0} opções de preço</p></div></article>)}</section>
  <section className="space-y-3"><div><h2 className="font-display text-xl font-black">Pedidos recebidos ({d.requests.length})</h2><p className="text-xs text-muted-foreground">Os pedidos são solicitações, não contratos confirmados.</p></div>
   {d.requests.map((r:any)=><article key={r.id} className="space-y-3 rounded-2xl border border-border bg-card p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-xs font-bold text-primary">{r.request_code} · {new Date(r.created_at).toLocaleString("pt-AO")}</p><h3 className="mt-1 font-bold">{r.service_title_snapshot}</h3><p className="text-sm text-muted-foreground">{r.customer_name} · {r.customer_phone}</p></div><span className="rounded-full bg-secondary px-3 py-1 text-xs font-bold">{statuses.find(s=>s[0]===r.status)?.[1]??r.status}</span></div>
    <div className="grid gap-2 text-sm sm:grid-cols-2"><p><b>Categoria:</b> {r.category_name_snapshot}</p><p><b>Modalidade:</b> {r.modality_snapshot||"A combinar"}</p><p><b>Local:</b> {r.location}</p><p><b>Data/hora:</b> {r.preferred_date??"A combinar"} · {r.preferred_time||"A combinar"}</p>{r.vehicle_type&&<p><b>Viatura:</b> {r.vehicle_type} {r.vehicle_model} · {r.wash_type}</p>}<p className="sm:col-span-2"><b>Observações:</b> {r.notes||"—"}</p><p><b>Preço/orçamento:</b> {r.admin_quote===null?"Por definir":r.admin_quote+" Kz"}</p></div>
    <div className="flex flex-wrap gap-2"><select aria-label="Estado do pedido" className={input+" max-w-xs"} value={r.status} onChange={e=>void changeStatus(r.id,e.target.value)}>{statuses.map(s=><option key={s[0]} value={s[0]}>{s[1]}</option>)}</select></div>
    {(d.events??[]).filter((ev:any)=>ev.request_id===r.id).length>0&&<details className="text-xs text-muted-foreground"><summary className="cursor-pointer font-semibold">Histórico de estados</summary><ul className="mt-2 space-y-1">{d.events.filter((ev:any)=>ev.request_id===r.id).map((ev:any)=><li key={ev.id}>{new Date(ev.created_at).toLocaleString("pt-AO")}: {ev.previous_status??"—"} → {ev.new_status} {ev.note&&"· "+ev.note}</li>)}</ul></details>}
   </article>)}
  </section>
 </div>;
}
