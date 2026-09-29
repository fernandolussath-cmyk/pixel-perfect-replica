import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Check, LogOut, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin } from "@/hooks/use-session";
import { setCommissionStatus, setProductStatus, reviewCommissionPayment, setSellerBlock } from "@/lib/admin.functions";
import { formatKz } from "@/lib/format";

export const Route = createFileRoute("/admin")({ component: AdminPage });
const card="rounded-2xl border border-border bg-card p-4";

function AdminPage(){
  const {isAdmin,loading}=useIsAdmin(); const navigate=useNavigate(); const [busy,setBusy]=useState<string|null>(null);
  const products=useQuery({queryKey:["admin-products"],enabled:isAdmin,queryFn:async()=>{const {data,error}=await supabase.from("products").select("id,name,price,status,rejection_reason,created_at,sellers(id,full_name,store_name)").order("created_at",{ascending:false}).limit(100);if(error)throw error;return data??[]}});
  const sellers=useQuery({queryKey:["admin-sellers"],enabled:isAdmin,queryFn:async()=>{const {data,error}=await supabase.from("sellers").select("*").order("created_at",{ascending:false});if(error)throw error;return data??[]}});
  const commissions=useQuery({queryKey:["admin-commissions"],enabled:isAdmin,queryFn:async()=>{const {data,error}=await supabase.from("commissions").select("*, sellers(full_name,store_name), sales(amount,products(name)), commission_payments(id,status,amount,reference,proof_path)").order("created_at",{ascending:false});if(error)throw error;return data??[]}});
  const notifications=useQuery({queryKey:["admin-notifications"],enabled:isAdmin,queryFn:async()=>{const {data,error}=await supabase.from("notifications").select("*").order("created_at",{ascending:false}).limit(20);if(error)throw error;return data??[]}});

  async function act(key:string,fn:()=>Promise<unknown>){setBusy(key);try{await fn();toast.success("Alteração guardada.");await Promise.all([products.refetch(),sellers.refetch(),commissions.refetch(),notifications.refetch()]);}catch(e){toast.error(e instanceof Error?e.message:"Não foi possível concluir a ação.");}finally{setBusy(null)}}

  if(loading)return <Shell>A carregar…</Shell>;
  if(!isAdmin)return <Shell><p>Acesso reservado ao administrador.</p><Link className="text-primary" to="/auth">Entrar com a conta autorizada</Link></Shell>;
  const pending=products.data?.filter(p=>p.status==="pendente").length??0;
  const pendingComm=commissions.data?.filter(c=>c.status==="pendente"||c.status==="em_analise").length??0;
  return <div className="min-h-screen bg-background">
    <header className="border-b border-border bg-card/80"><div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4"><Link to="/" className="font-display text-xl font-black">Bazar do <span className="text-primary">Bié</span></Link><button onClick={async()=>{await supabase.auth.signOut();navigate({to:"/"})}} className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm"><LogOut className="h-4 w-4"/>Sair</button></div></header>
    <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <div><p className="text-xs uppercase tracking-wider text-primary">Administração</p><h1 className="font-display text-2xl font-black">Painel do Bazar do Bié</h1></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><Stat label="Vendedores" value={sellers.data?.length??0}/><Stat label="Pendentes" value={pending}/><Stat label="Comissões" value={pendingComm}/><Stat label="Notificações" value={notifications.data?.length??0}/></div>
      <section><h2 className="mb-3 font-display text-lg font-black">Produtos para aprovação</h2><div className="space-y-2">{products.data?.filter(p=>p.status==="pendente").map(p=><div key={p.id} className={card+" flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"}><div><p className="font-semibold">{p.name}</p><p className="text-sm text-muted-foreground">{formatKz(p.price)} · {p.sellers?.store_name||p.sellers?.full_name}</p></div><div className="flex gap-2"><button disabled={busy===p.id} onClick={()=>act(p.id,()=>setProductStatus({data:{productId:p.id,status:"aprovado"}}))} className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground"><Check className="h-4 w-4"/>Aprovar</button><button disabled={busy===p.id} onClick={()=>act(p.id,()=>setProductStatus({data:{productId:p.id,status:"rejeitado",reason:"Produto rejeitado pelo administrador."}}))} className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-2 text-sm"><X className="h-4 w-4"/>Rejeitar</button></div></div>)}</div></section>
      <section><h2 className="mb-3 font-display text-lg font-black">Comissões</h2><div className="space-y-2">{commissions.data?.map(c=>{const pay=c.commission_payments?.find((p:any)=>p.status==="em_analise");return <div key={c.id} className={card+" flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"}><div><p className="font-semibold">{formatKz(c.amount)} · {c.status}</p><p className="text-sm text-muted-foreground">{c.sellers?.store_name||c.sellers?.full_name} · {c.sales?.products?.name||"Venda"}</p></div><div className="flex flex-wrap gap-2">{pay&&<><button disabled={busy===pay.id} onClick={()=>act(pay.id,()=>reviewCommissionPayment({data:{paymentId:pay.id,approve:true,note:"Pagamento confirmado."}}))} className="rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground">Confirmar pagamento</button><button disabled={busy===pay.id} onClick={()=>act(pay.id,()=>reviewCommissionPayment({data:{paymentId:pay.id,approve:false,note:"Pagamento não confirmado."}}))} className="rounded-xl border border-border px-3 py-2 text-sm">Rejeitar pagamento</button></>}{c.status==="pendente"&&!pay&&<button disabled={busy===c.id} onClick={()=>act(c.id,()=>setCommissionStatus({data:{commissionId:c.id,status:"em_analise"}}))} className="rounded-xl border border-border px-3 py-2 text-sm">Marcar em análise</button>}</div></div>})}</div></section>
      <section><h2 className="mb-3 font-display text-lg font-black">Vendedores</h2><div className="space-y-2">{sellers.data?.map(s=><div key={s.id} className={card+" flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"}><div><p className="font-semibold">{s.store_name||s.full_name}</p><p className="text-sm text-muted-foreground">{s.municipality} · {s.account_status}</p>{s.block_reason&&<p className="text-xs text-destructive">{s.block_reason}</p>}</div><button onClick={()=>act(s.id,()=>setSellerBlock({data:{sellerId:s.id,canPublish:!s.can_publish,reason:s.can_publish?"Bloqueado pelo administrador.":""}}))} className="rounded-xl border border-border px-3 py-2 text-sm">{s.can_publish?"Bloquear":"Desbloquear"}</button></div>)}</div></section>
      <section><h2 className="mb-3 font-display text-lg font-black">Atividade recente</h2><div className="space-y-2">{notifications.data?.map(n=><div key={n.id} className={card}><p className="text-sm">{n.message}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(n.created_at).toLocaleString("pt-AO")}</p></div>)}</div></section>
    </main>
  </div>
}
function Stat({label,value}:{label:string,value:number}){return <div className={card}><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 font-display text-2xl font-black">{value}</p></div>}
function Shell({children}:{children:React.ReactNode}){return <div className="min-h-screen bg-background p-6"><div className="mx-auto max-w-xl rounded-2xl border border-border bg-card p-5">{children}</div></div>}
