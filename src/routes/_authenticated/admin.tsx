import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent } from "react";
import { Check, CircleAlert, LayoutDashboard, LogOut, MessageSquare, Package, RefreshCw, Settings, ShieldCheck, Store, Tags, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin, useSession } from "@/hooks/use-session";
import { setProductStatus, setSellerBlock, reviewCommissionPayment, saveCategory, deleteCategory, markNotificationsRead, saveSettings, deleteComment } from "@/lib/admin.functions";
import { formatKz, formatDate } from "@/lib/format";
import { signedProofUrl } from "@/lib/images";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({ meta: [{ title: "Administração — Bazar do Bié" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: AdminPage,
});

type Tab = "resumo" | "produtos" | "vendedores" | "pagamentos" | "categorias" | "comentarios" | "definicoes" | "notificacoes";

const btn = "inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition disabled:opacity-50";
const primary = btn + " bg-primary text-primary-foreground";
const outline = btn + " border border-border bg-background hover:bg-secondary";

function AdminPage() {
  const qc = useQueryClient();
  const { user } = useSession();
  const { isAdmin, loading } = useIsAdmin();
  const [tab, setTab] = useState<Tab>("resumo");
  const [busyId, setBusyId] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [categoryDescription, setCategoryDescription] = useState("");
  const [categoryBusy, setCategoryBusy] = useState(false);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsForm, setSettingsForm] = useState({contactEmail:"",adminEmail:"",whatsapp:"",instagramUrl:"",deliveryNote:"",bankName:"",accountHolder:"",accountNumber:"",iban:"",bankNotes:""});

  const products = useQuery({ queryKey: ["admin-products"], enabled: isAdmin, queryFn: async () => {
    const { data, error } = await supabase.from("products").select("id,name,price,status,created_at,location,rejection_reason,seller_id,sellers(full_name,store_name,phone)").order("created_at", {ascending:false}).limit(200);
    if (error) throw error; return data ?? [];
  }});
  const sellers = useQuery({ queryKey: ["admin-sellers"], enabled: isAdmin, queryFn: async () => {
    const { data, error } = await supabase.from("sellers").select("id,user_id,full_name,store_name,phone,municipality,account_status,can_publish,block_reason,created_at").order("created_at", {ascending:false}).limit(200);
    if (error) throw error; return data ?? [];
  }});
  const payments = useQuery({ queryKey: ["admin-payments"], enabled: isAdmin, queryFn: async () => {
    const { data, error } = await supabase.from("commission_payments").select("id,amount,paid_on,method,reference,proof_path,status,admin_note,created_at,seller_id,commission_id,sellers(full_name,store_name,phone)").order("created_at", {ascending:false}).limit(200);
    if (error) throw error; return data ?? [];
  }});
  const categories = useQuery({ queryKey: ["admin-categories"], enabled: isAdmin, queryFn: async () => {
    const { data, error } = await supabase.from("categories").select("id,name,slug,description,active,position").order("position").order("name");
    if (error) throw error; return data ?? [];
  }});
  const comments = useQuery({ queryKey: ["admin-comments"], enabled: isAdmin, queryFn: async () => {
    const { data, error } = await supabase.from("comments").select("id,author_name,text,status,created_at,product_id,products(name)").order("created_at", {ascending:false}).limit(200);
    if (error) throw error; return data ?? [];
  }});
  const settings = useQuery({ queryKey: ["admin-settings"], enabled: isAdmin, queryFn: async () => {
    const [siteResult, bankResult] = await Promise.all([
      supabase.from("site_settings").select("*").eq("id",true).maybeSingle(),
      supabase.from("bank_settings").select("*").eq("id",true).maybeSingle(),
    ]);
    if (siteResult.error) throw siteResult.error;
    if (bankResult.error) throw bankResult.error;
    return {site:siteResult.data, bank:bankResult.data};
  }});
  const notifications = useQuery({ queryKey: ["admin-notifications"], enabled: isAdmin, queryFn: async () => {
    const { data, error } = await supabase.from("notifications").select("id,type,message,read,created_at").order("created_at", {ascending:false}).limit(100);
    if (error) throw error; return data ?? [];
  }});
  const runProductStatus = useServerFn(setProductStatus);
  const runSellerBlock = useServerFn(setSellerBlock);
  const runReviewPayment = useServerFn(reviewCommissionPayment);
  const runSaveCategory = useServerFn(saveCategory);
  const runDeleteCategory = useServerFn(deleteCategory);
  const runMarkNotifications = useServerFn(markNotificationsRead);
  const runSaveSettings = useServerFn(saveSettings);
  const runDeleteComment = useServerFn(deleteComment);

  useEffect(() => {
    if (!settings.data) return;
    setSettingsForm({
      contactEmail:settings.data.site?.contact_email ?? "", adminEmail:settings.data.site?.admin_email ?? "",
      whatsapp:settings.data.site?.whatsapp ?? "", instagramUrl:settings.data.site?.instagram_url ?? "",
      deliveryNote:settings.data.site?.delivery_note ?? "", bankName:settings.data.bank?.bank_name ?? "",
      accountHolder:settings.data.bank?.account_holder ?? "", accountNumber:settings.data.bank?.account_number ?? "",
      iban:settings.data.bank?.iban ?? "", bankNotes:settings.data.bank?.notes ?? "",
    });
  }, [settings.data]);

  async function refresh() {
    await Promise.all([products.refetch(), sellers.refetch(), payments.refetch(), categories.refetch(), notifications.refetch(), comments.refetch(), settings.refetch()]);
  }
  async function changeProduct(id: string, status: "aprovado" | "rejeitado" | "suspenso") {
    const reason = status === "rejeitado" ? window.prompt("Motivo da rejeição (opcional):") ?? "" : "";
    setBusyId(id);
    try { await runProductStatus({ data: { productId: id, status, reason } }); toast.success("Estado do produto atualizado."); await refresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao atualizar produto."); }
    finally { setBusyId(""); }
  }
  async function toggleSeller(s: {id:string;can_publish:boolean}) {
    const reason = s.can_publish ? window.prompt("Motivo do bloqueio (opcional):") ?? "" : "";
    setBusyId(s.id);
    try { await runSellerBlock({ data: { sellerId: s.id, canPublish: !s.can_publish, reason } }); toast.success("Estado do vendedor atualizado."); await sellers.refetch(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao atualizar vendedor."); }
    finally { setBusyId(""); }
  }
  async function reviewPayment(id: string, approve: boolean) {
    const note = window.prompt(approve ? "Nota administrativa (opcional):" : "Motivo da rejeição:") ?? "";
    setBusyId(id);
    try { await runReviewPayment({ data: { paymentId: id, approve, note } }); toast.success(approve ? "Pagamento confirmado." : "Pagamento rejeitado."); await refresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Falha ao rever pagamento."); }
    finally { setBusyId(""); }
  }
  async function addCategory(e: FormEvent) {
    e.preventDefault(); setCategoryBusy(true);
    try { await runSaveCategory({data:{id:null,name:categoryName,description:categoryDescription,active:true}}); setCategoryName(""); setCategoryDescription(""); await categories.refetch(); toast.success("Categoria criada."); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível criar a categoria."); }
    finally { setCategoryBusy(false); }
  }
  async function removeCategory(id: string) {
    if (!window.confirm("Eliminar esta categoria? Os produtos associados ficarão sem categoria.")) return;
    try { await runDeleteCategory({data:{id}}); await categories.refetch(); toast.success("Categoria eliminada."); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível eliminar a categoria."); }
  }
  async function signOut() { await supabase.auth.signOut(); window.location.href = "/admin-login"; }
  async function moderateComment(id:string,status:string) {
    try { const {error}=await supabase.from("comments").update({status}).eq("id",id); if(error)throw error; await comments.refetch(); toast.success(status==="publicado"?"Comentário publicado.":"Comentário ocultado."); }
    catch(e){toast.error(e instanceof Error?e.message:"Não foi possível moderar o comentário.");}
  }
  async function removeComment(id:string) {
    if(!window.confirm("Eliminar este comentário permanentemente?"))return;
    try {await runDeleteComment({data:{id}});await comments.refetch();toast.success("Comentário eliminado.");}
    catch(e){toast.error(e instanceof Error?e.message:"Não foi possível eliminar o comentário.");}
  }
  async function saveAdminSettings(e:FormEvent) {
    e.preventDefault();setSettingsBusy(true);
    try {await runSaveSettings({data:settingsForm});await settings.refetch();toast.success("Definições guardadas.");}
    catch(e){toast.error(e instanceof Error?e.message:"Não foi possível guardar as definições.");}
    finally{setSettingsBusy(false);}
  }

  if (loading || !user) return <main className="grid min-h-screen place-items-center p-6"><p className="text-sm text-muted-foreground">A verificar a sessão…</p></main>;
  if (!isAdmin) return <main className="flex min-h-screen items-center justify-center px-4 py-10"><section className="max-w-md rounded-2xl border border-border bg-card p-6 text-center"><ShieldCheck className="mx-auto h-10 w-10 text-primary"/><h1 className="mt-3 font-display text-xl font-black">Acesso reservado</h1><p className="mt-2 text-sm text-muted-foreground">A tua conta está autenticada, mas ainda não tem a função de administrador.</p><Link to="/admin-login" className={primary + " mt-5"}>Configurar acesso de administrador</Link></section></main>;

  const pendingProducts = (products.data ?? []).filter(p => p.status === "pendente").length;
  const pendingPayments = (payments.data ?? []).filter(p => p.status === "em_analise").length;
  const unread = (notifications.data ?? []).filter(n => !n.read).length;

  return <main className="min-h-screen bg-background">
    <header className="sticky top-0 z-30 border-b border-border/80 bg-background/90 backdrop-blur-xl"><div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-4">
      <Link to="/" className="flex items-center gap-3 font-display text-lg font-black"><span className="grid h-10 w-10 place-items-center rounded-2xl bg-primary text-xl text-primary-foreground shadow-lg shadow-primary/15">B</span><span>Bazar do <span className="text-primary">Bié</span><span className="mt-0.5 block font-sans text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground">Centro de gestão</span></span></Link>
      <div className="flex items-center gap-2"><button onClick={() => void refresh()} className={outline}><RefreshCw className="h-4 w-4"/> Atualizar</button><button onClick={() => void signOut()} className={outline}><LogOut className="h-4 w-4"/> Sair</button></div>
    </div></header>
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 lg:grid-cols-[240px_minmax(0,1fr)] lg:gap-8 lg:py-8">
      <aside className="space-y-2 lg:sticky lg:top-24 lg:self-start">
        <div className="mb-4 rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card p-4 shadow-sm"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary"><ShieldCheck className="h-5 w-5"/></div><p className="mt-3 font-display font-bold">Painel administrativo</p><p className="mt-1 break-all text-xs text-muted-foreground">{user.email}</p><span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-emerald-700"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400"/> Acesso autorizado</span></div>
        {([["resumo","Resumo",LayoutDashboard],["produtos","Produtos",Package],["vendedores","Vendedores",Store],["pagamentos","Pagamentos",Wallet],["categorias","Categorias",Tags],["comentarios","Comentários",MessageSquare],["definicoes","Definições",Settings],["notificacoes","Notificações",CircleAlert]] as const).map(([key,label,Icon]) => <button key={key} onClick={() => setTab(key)} className={(tab===key ? "bg-primary text-primary-foreground shadow-md shadow-primary/10" : "border border-transparent text-muted-foreground hover:border-border hover:bg-card hover:text-foreground") + " flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition"}><Icon className="h-4 w-4"/>{label}{key==="produtos"&&pendingProducts>0?<span className="ml-auto rounded-full bg-background/20 px-2">{pendingProducts}</span>:key==="pagamentos"&&pendingPayments>0?<span className="ml-auto rounded-full bg-background/20 px-2">{pendingPayments}</span>:key==="notificacoes"&&unread>0?<span className="ml-auto rounded-full bg-background/20 px-2">{unread}</span>:null}</button>)}
      </aside>
      <section className="min-w-0 space-y-5">
        {tab==="resumo" && <>
          <div className="rounded-3xl border border-primary/15 bg-gradient-to-br from-primary/10 via-card to-card p-5 sm:p-7"><p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">Centro de controlo</p><h1 className="mt-2 font-display text-2xl font-black sm:text-3xl">Visão geral</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Acompanha as operações do Bazar do Bié num só lugar. Revê publicações, acompanha pagamentos e mantém a comunidade organizada.</p><div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><span className="rounded-full border border-border bg-background/70 px-3 py-1.5">Gestão da plataforma</span><span className="rounded-full border border-border bg-background/70 px-3 py-1.5">Moderação e segurança</span></div></div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[[ "Produtos pendentes",pendingProducts ],["Vendedores",sellers.data?.length??0],["Pagamentos em análise",pendingPayments],["Notificações por ler",unread]].map(([label,value])=><div key={label} className="group rounded-2xl border border-border bg-card p-4 transition hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg hover:shadow-black/10 sm:p-5"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-3 font-display text-3xl font-black tracking-tight">{value}</p><div className="mt-3 h-1 w-10 rounded-full bg-primary/60 transition-all group-hover:w-16"/></div>)}</div>
          <div className="rounded-2xl border border-border bg-card p-4"><h2 className="font-display text-lg font-bold">Tarefas pendentes</h2><div className="mt-3 grid gap-2 sm:grid-cols-2"><button className={outline+" justify-between"} onClick={()=>setTab("produtos")}>Rever produtos <span>{pendingProducts}</span></button><button className={outline+" justify-between"} onClick={()=>setTab("pagamentos")}>Rever pagamentos <span>{pendingPayments}</span></button></div></div>
        </>}
        {tab==="produtos" && <><h1 className="font-display text-2xl font-black">Moderação de produtos</h1>{products.isLoading?<p>A carregar produtos…</p>:<div className="space-y-3">{(products.data??[]).map(p=><article key={p.id} className="rounded-2xl border border-border bg-card p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h2 className="font-bold">{p.name}</h2><p className="mt-1 text-sm text-primary">{formatKz(p.price)}</p><p className="text-xs text-muted-foreground">{(p.sellers as any)?.store_name || (p.sellers as any)?.full_name || "Vendedor"} · {p.location} · {formatDate(p.created_at)}</p><p className="mt-2 text-xs">Estado: <b>{p.status}</b>{p.rejection_reason? " · "+p.rejection_reason:""}</p></div><div className="flex flex-wrap gap-2">{p.status!=="aprovado"&&<button disabled={busyId===p.id} onClick={()=>void changeProduct(p.id,"aprovado")} className={primary}><Check className="h-4 w-4"/> Aprovar</button>}{p.status!=="rejeitado"&&<button disabled={busyId===p.id} onClick={()=>void changeProduct(p.id,"rejeitado")} className={outline}><X className="h-4 w-4"/> Rejeitar</button>}{p.status==="aprovado"&&<button disabled={busyId===p.id} onClick={()=>void changeProduct(p.id,"suspenso")} className={outline}>Suspender</button>}</div></div></article>)}</div>}</>}
        {tab==="vendedores" && <><h1 className="font-display text-2xl font-black">Gestão de vendedores</h1>{sellers.isLoading?<p>A carregar vendedores…</p>:<div className="space-y-3">{(sellers.data??[]).map(s=><article key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4"><div><h2 className="font-bold">{s.store_name||s.full_name}</h2><p className="text-sm text-muted-foreground">{s.phone} · {s.municipality}</p><p className="mt-1 text-xs">Conta: {s.account_status} · Publicação: {s.can_publish?"ativa":"bloqueada"}</p>{s.block_reason&&<p className="text-xs text-muted-foreground">{s.block_reason}</p>}</div><button disabled={busyId===s.id} onClick={()=>void toggleSeller(s)} className={s.can_publish?outline:primary}>{s.can_publish?"Bloquear":"Desbloquear"}</button></article>)}</div>}</>}
        {tab==="pagamentos" && <><h1 className="font-display text-2xl font-black">Revisão de pagamentos</h1>{payments.isLoading?<p>A carregar pagamentos…</p>:<div className="space-y-3">{(payments.data??[]).map(p=><article key={p.id} className="rounded-2xl border border-border bg-card p-4"><div className="flex flex-wrap justify-between gap-3"><div><h2 className="font-bold">{formatKz(p.amount)}</h2><p className="text-sm text-muted-foreground">{(p.sellers as any)?.store_name||(p.sellers as any)?.full_name||"Vendedor"} · {p.method} · {p.paid_on}</p><p className="mt-1 text-xs">Estado: {p.status}{p.reference?" · Referência: "+p.reference:""}</p>{p.proof_path&&<button className={outline+" mt-2"} onClick={async()=>{const url=await signedProofUrl(p.proof_path!);if(url)window.open(url,"_blank","noopener,noreferrer");else toast.error("Não foi possível abrir o comprovativo.");}}>Abrir comprovativo</button>}{p.admin_note&&<p className="text-xs">Nota: {p.admin_note}</p>}</div>{p.status==="em_analise"&&<div className="flex gap-2"><button disabled={busyId===p.id} onClick={()=>void reviewPayment(p.id,true)} className={primary}><Check className="h-4 w-4"/> Confirmar</button><button disabled={busyId===p.id} onClick={()=>void reviewPayment(p.id,false)} className={outline}><X className="h-4 w-4"/> Rejeitar</button></div>}</div></article>)}</div>}</>}
        {tab==="categorias" && <><h1 className="font-display text-2xl font-black">Categorias</h1><form onSubmit={addCategory} className="grid gap-2 rounded-2xl border border-border bg-card p-4 sm:grid-cols-[1fr_1fr_auto]"><input required minLength={2} maxLength={60} value={categoryName} onChange={e=>setCategoryName(e.target.value)} placeholder="Nome da categoria" className="h-11 rounded-xl border border-border bg-background px-3 text-sm"/><input maxLength={200} value={categoryDescription} onChange={e=>setCategoryDescription(e.target.value)} placeholder="Descrição (opcional)" className="h-11 rounded-xl border border-border bg-background px-3 text-sm"/><button disabled={categoryBusy} className={primary}>Adicionar</button></form><div className="space-y-2">{(categories.data??[]).map(c=><article key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3"><div><p className="font-semibold">{c.name}</p><p className="text-xs text-muted-foreground">{c.slug} · {c.active?"ativa":"inativa"}</p></div><button onClick={()=>void removeCategory(c.id)} className={outline}>Eliminar</button></article>)}</div></>}
        {tab==="comentarios" && <><h1 className="font-display text-2xl font-black">Moderação de comentários</h1>{comments.isLoading?<p>A carregar comentários…</p>:<div className="space-y-3">{(comments.data??[]).map(c=><article key={c.id} className="rounded-2xl border border-border bg-card p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="font-bold">{c.author_name}</p><p className="mt-1 text-sm">{c.text}</p><p className="mt-1 text-xs text-muted-foreground">Produto: {(c.products as any)?.name||"Produto removido"} · {formatDate(c.created_at)} · {c.status}</p></div><div className="flex flex-wrap gap-2">{c.status!=="publicado"&&<button className={primary} onClick={()=>void moderateComment(c.id,"publicado")}>Publicar</button>}{c.status==="publicado"&&<button className={outline} onClick={()=>void moderateComment(c.id,"oculto")}>Ocultar</button>}<button className={outline} onClick={()=>void removeComment(c.id)}>Eliminar</button></div></div></article>)}</div>}</>}
        {tab==="definicoes" && <><h1 className="font-display text-2xl font-black">Definições da plataforma</h1><p className="text-sm text-muted-foreground">Estes dados aparecem no site e ajudam os vendedores a identificar como pagar as comissões.</p><form onSubmit={saveAdminSettings} className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
          <h2 className="font-bold">Contacto e redes sociais</h2><div className="grid gap-3 sm:grid-cols-2">
          {([["contactEmail","Email de contacto","email"],["adminEmail","Email do administrador","email"],["whatsapp","WhatsApp (com indicativo)","tel"],["instagramUrl","URL do Instagram","url"]] as const).map(([key,label,type])=><label key={key} className="space-y-1 text-sm font-semibold">{label}<input required={key!=="instagramUrl"} type={type} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm font-normal" value={settingsForm[key]} onChange={e=>setSettingsForm(v=>({...v,[key]:e.target.value}))}/></label>)}
          <label className="space-y-1 text-sm font-semibold sm:col-span-2">Nota de entrega<textarea required maxLength={300} rows={2} className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-normal" value={settingsForm.deliveryNote} onChange={e=>setSettingsForm(v=>({...v,deliveryNote:e.target.value}))}/></label></div>
          <h2 className="border-t border-border pt-4 font-bold">Dados bancários para comissões</h2><div className="grid gap-3 sm:grid-cols-2">
          {([["bankName","Banco"],["accountHolder","Titular da conta"],["accountNumber","Número da conta"],["iban","IBAN"]] as const).map(([key,label])=><label key={key} className="space-y-1 text-sm font-semibold">{label}<input className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm font-normal" value={settingsForm[key]} onChange={e=>setSettingsForm(v=>({...v,[key]:e.target.value}))}/></label>)}
          <label className="space-y-1 text-sm font-semibold sm:col-span-2">Instruções de pagamento<textarea rows={3} maxLength={400} className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-normal" value={settingsForm.bankNotes} onChange={e=>setSettingsForm(v=>({...v,bankNotes:e.target.value}))}/></label></div>
          <button disabled={settingsBusy} className={primary}>{settingsBusy?"A guardar…":"Guardar definições"}</button>
        </form></>}
        {tab==="notificacoes" && <><div className="flex flex-wrap items-center justify-between gap-2"><h1 className="font-display text-2xl font-black">Notificações</h1><button className={outline} onClick={async()=>{try{await runMarkNotifications({data:undefined});await notifications.refetch();toast.success("Notificações marcadas como lidas.")}catch(e){toast.error(e instanceof Error?e.message:"Falha ao atualizar notificações.")}}}>Marcar todas como lidas</button></div><div className="space-y-2">{(notifications.data??[]).map(n=><article key={n.id} className={"rounded-xl border border-border p-3 "+(n.read?"bg-card":"bg-primary/5")}><div className="flex justify-between gap-2"><p className="text-sm">{n.message}</p><span className="shrink-0 text-xs text-muted-foreground">{n.read?"Lida":"Nova"}</span></div><p className="mt-1 text-xs text-muted-foreground">{n.type} · {formatDate(n.created_at)}</p></article>)}</div></>}
      </section>
    </div>
  </main>;
}
