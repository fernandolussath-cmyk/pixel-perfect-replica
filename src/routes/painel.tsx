import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { LogOut, Plus, Store, Upload, Wallet, MessageCircle, Copy, Building2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMySeller, useSession } from "@/hooks/use-session";
import { useCategories } from "@/lib/queries";
import { formatKz } from "@/lib/format";
import { createProduct, markProductSold, submitCommissionPayment, updateProduct } from "@/lib/seller.functions";
import { uploadPaymentProof, uploadProductImage } from "@/lib/images";

export const Route = createFileRoute("/painel")({ component: SellerPanel });

const input = "h-10 w-full rounded-xl border border-border bg-card px-3 text-sm";
const card = "rounded-2xl border border-border bg-card p-4";

function SellerPanel() {
  const { user, loading: sessionLoading } = useSession();
  const { seller, loading, refetch } = useMySeller();
  const { data: categories } = useCategories();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [proofBusy, setProofBusy] = useState(false);
  const [form, setForm] = useState({ name:"", categoryId:"", description:"", price:"", quantity:"1", location:"", contactPhone:"", condition:"novo" as "novo"|"usado" });
  const [files, setFiles] = useState<File[]>([]);
  const [payment, setPayment] = useState<{id:string,amount:number}|null>(null);
  const [paymentForm, setPaymentForm] = useState({paidOn:new Date().toISOString().slice(0,10),method:"",reference:"",proof:null as File|null});

  const products = useQuery({
    queryKey:["my-products", seller?.id],
    enabled:!!seller,
    queryFn:async()=> {
      const {data,error}=await supabase.from("products").select("*, categories(name), product_images(url,position)").eq("seller_id",seller!.id).order("created_at",{ascending:false});
      if(error) throw error; return data ?? [];
    }
  });
  const paymentDetails = useQuery({
    queryKey:["seller-payment-details"],
    enabled:!!user && !!seller,
    queryFn:async()=>{
      const [{data:site,error:siteError},{data:bank,error:bankError}]=await Promise.all([
        supabase.from("site_settings").select("whatsapp").eq("id",true).maybeSingle(),
        supabase.from("bank_settings").select("bank_name,account_holder,account_number,iban,notes").eq("id",true).maybeSingle(),
      ]);
      if(siteError) throw siteError;
      if(bankError) throw bankError;
      return {whatsapp:site?.whatsapp??"",bank};
    }
  });

  const commissions = useQuery({
    queryKey:["my-commissions", seller?.id],
    enabled:!!seller,
    queryFn:async()=> {
      const {data,error}=await supabase.from("commissions").select("*, sales(amount,sold_at,products(name))").eq("seller_id",seller!.id).order("created_at",{ascending:false});
      if(error) throw error; return data ?? [];
    }
  });

  if (sessionLoading || loading) return <Shell>Carregando painel…</Shell>;
  if (!user) return <Shell><p>Precisa de entrar para continuar.</p><Link className="text-primary" to="/auth">Entrar</Link></Shell>;
  if (!seller) return <Shell><p>A sua conta de vendedor ainda não foi criada. Saia e entre novamente após confirmar o email.</p></Shell>;

  async function submit(e:FormEvent) {
    e.preventDefault(); setBusy(true);
    try {
      const paths = await Promise.all(files.map(f=>uploadProductImage(user.id,f)));
      await createProduct({data:{name:form.name,categoryId:form.categoryId||null,description:form.description,price:Number(form.price),quantity:Number(form.quantity),location:form.location,contactPhone:form.contactPhone,condition:form.condition,imagePaths:paths}});
      toast.success("Produto enviado para aprovação."); setShowForm(false); setFiles([]);
      setForm({name:"",categoryId:"",description:"",price:"",quantity:"1",location:"",contactPhone:"",condition:"novo"});
      await products.refetch();
    } catch(e){toast.error(e instanceof Error?e.message:"Não foi possível criar o produto.");} finally{setBusy(false);}
  }

  async function sold(id:string, price:number) {
    const amount=window.prompt("Valor final da venda (Kz):",String(price)); if(!amount) return;
    try { const r=await markProductSold({data:{productId:id,amount:Number(amount),buyerName:""}}); toast.success(`Venda registada. Comissão: ${formatKz(r.commissionAmount)}`); await Promise.all([products.refetch(),commissions.refetch(),refetch()]); }
    catch(e){toast.error(e instanceof Error?e.message:"Erro ao registar venda.");}
  }

  async function pay(e:FormEvent) {
    e.preventDefault(); if(!payment) return; setProofBusy(true);
    try {
      let path:string|null=null; if(paymentForm.proof) path=await uploadPaymentProof(user.id,paymentForm.proof);
      await submitCommissionPayment({data:{commissionId:payment.id,amount:payment.amount,paidOn:paymentForm.paidOn,method:paymentForm.method,reference:paymentForm.reference,proofPath:path}});
      toast.success("Pagamento enviado para análise."); setPayment(null); await Promise.all([commissions.refetch(),refetch()]);
    } catch(e){toast.error(e instanceof Error?e.message:"Erro ao informar pagamento.");} finally{setProofBusy(false);}
  }

  return <div className="min-h-screen bg-background">
    <header className="border-b border-border bg-card/80"><div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
      <Link to="/" className="font-display text-xl font-black">Bazar do <span className="text-primary">Bié</span></Link>
      <button onClick={async()=>{await supabase.auth.signOut();navigate({to:"/"})}} className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm"><LogOut className="h-4 w-4"/>Sair</button>
    </div></header>
    <main className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end"><div><p className="text-xs uppercase tracking-wider text-primary">Área do vendedor</p><h1 className="font-display text-2xl font-black">{seller.store_name || seller.full_name}</h1><p className="text-sm text-muted-foreground">{seller.municipality} · {seller.account_status}</p></div>
      <button onClick={()=>setShowForm(!showForm)} disabled={!seller.can_publish} className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50"><Plus className="h-4 w-4"/>Novo produto</button></div>
      {!seller.can_publish && <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-sm">A sua conta está bloqueada para novas publicações enquanto houver comissão pendente. Pode consultar os seus dados e informar o pagamento abaixo.</div>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4"><Stat label="Produtos" value={products.data?.length??0}/><Stat label="Ativos" value={products.data?.filter(p=>p.status==="aprovado").length??0}/><Stat label="Pendentes" value={products.data?.filter(p=>p.status==="pendente").length??0}/><Stat label="Comissões pendentes" value={commissions.data?.filter(c=>c.status==="pendente").length??0}/></div>
      {showForm && <form onSubmit={submit} className={card+" grid gap-3 sm:grid-cols-2"}>
        <input required className={input} placeholder="Nome do produto" value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/>
        <select className={input} value={form.categoryId} onChange={e=>setForm({...form,categoryId:e.target.value})}><option value="">Sem categoria</option>{categories?.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <input required type="number" min="0" className={input} placeholder="Preço (Kz)" value={form.price} onChange={e=>setForm({...form,price:e.target.value})}/>
        <input required type="number" min="0" className={input} placeholder="Quantidade" value={form.quantity} onChange={e=>setForm({...form,quantity:e.target.value})}/>
        <input required className={input} placeholder="Localização" value={form.location} onChange={e=>setForm({...form,location:e.target.value})}/>
        <input required className={input} placeholder="Telefone de contacto" value={form.contactPhone} onChange={e=>setForm({...form,contactPhone:e.target.value})}/>
        <select className={input} value={form.condition} onChange={e=>setForm({...form,condition:e.target.value as "novo"|"usado"})}><option value="novo">Novo</option><option value="usado">Usado</option></select>
        <label className="flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-dashed border-border px-3 text-sm"><Upload className="h-4 w-4"/>Fotos (até 8)<input hidden type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e=>setFiles(Array.from(e.target.files??[]).slice(0,8))}/><span className="truncate text-muted-foreground">{files.length ? `${files.length} selecionada(s)` : "Selecionar"}</span></label>
        <textarea className={input+" h-24 py-2 sm:col-span-2"} placeholder="Descrição" value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/>
        <button disabled={busy} className="rounded-xl bg-primary py-2 font-bold text-primary-foreground sm:col-span-2">{busy?"A enviar…":"Enviar para aprovação"}</button>
      </form>}
      <section><h2 className="mb-3 font-display text-lg font-black">Os meus produtos</h2><div className="space-y-2">{products.data?.map(p=><div key={p.id} className={card+" flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"}><div><p className="font-semibold">{p.name}</p><p className="text-sm text-muted-foreground">{formatKz(p.price)} · {p.status} · {p.quantity} unidade(s)</p>{p.rejection_reason&&<p className="text-xs text-destructive">{p.rejection_reason}</p>}</div>{p.status==="aprovado"&&<button onClick={()=>sold(p.id,p.price)} className="rounded-xl border border-border px-3 py-2 text-sm font-semibold">Marcar vendido</button>}</div>)}</div></section>
      <section className={card}>
        <div className="mb-3 flex items-center gap-2"><Building2 className="h-5 w-5 text-primary"/><h2 className="font-display text-lg font-black">Como pagar a comissão</h2></div>
        <p className="mb-4 text-sm text-muted-foreground">Transfere o valor da comissão para os dados abaixo. Depois, informa o pagamento no painel e envia o comprovativo pelo WhatsApp para facilitar a confirmação.</p>
        {paymentDetails.isLoading ? <p className="text-sm text-muted-foreground">A carregar os dados de pagamento…</p> : paymentDetails.error ? <p className="text-sm text-destructive">Não foi possível carregar os dados de pagamento. Atualiza a página ou contacta o administrador.</p> : (
          <div className="space-y-3">
            {paymentDetails.data?.bank && <>
              <div className="grid gap-3 sm:grid-cols-2">
                <PaymentDetail label="Banco" value={paymentDetails.data.bank.bank_name}/>
                <PaymentDetail label="Titular da conta" value={paymentDetails.data.bank.account_holder}/>
                <PaymentDetail label="Número da conta" value={paymentDetails.data.bank.account_number}/>
                <PaymentDetail label="IBAN" value={paymentDetails.data.bank.iban}/>
              </div>
              {paymentDetails.data.bank.notes && <p className="rounded-xl bg-background p-3 text-sm"><strong>Instruções:</strong> {paymentDetails.data.bank.notes}</p>}
              {!paymentDetails.data.bank.bank_name && !paymentDetails.data.bank.account_number && !paymentDetails.data.bank.iban && <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm">O administrador ainda não configurou os dados bancários. Contacta-o pelo WhatsApp antes de efetuar o pagamento.</p>}
            </>}
            {(() => {
              const phone = (paymentDetails.data?.whatsapp ?? "").replace(/\\D/g, "");
              const message = encodeURIComponent("Olá, sou vendedor no Bazar do Bié. Gostaria de confirmar os dados para pagamento da minha comissão e enviar o comprovativo.");
              return phone ? <a href={`https://wa.me/${phone}?text=${message}`} target="_blank" rel="noreferrer" className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 py-3 text-sm font-bold text-white sm:w-auto"><MessageCircle className="h-4 w-4"/>Contactar pelo WhatsApp e enviar comprovativo</a> : <p className="text-sm text-muted-foreground">O WhatsApp do administrador ainda não foi configurado.</p>;
            })()}
            <p className="text-xs text-muted-foreground">Por segurança, o botão abre o WhatsApp com uma mensagem preparada. Anexa o comprovativo na conversa antes de enviar. Também podes carregar o ficheiro no formulário “Informar pagamento” abaixo.</p>
          </div>
        )}
      </section>
      <section><h2 className="mb-3 font-display text-lg font-black">Comissões</h2><div className="space-y-2">{commissions.data?.map(c=><div key={c.id} className={card+" flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"}><div><p className="font-semibold">{formatKz(c.amount)} · {c.status}</p><p className="text-xs text-muted-foreground">5% da venda · {c.sales?.products?.name ?? "Produto"}</p></div>{c.status==="pendente"&&<button onClick={()=>setPayment({id:c.id,amount:c.amount})} className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground"><Wallet className="h-4 w-4"/>Informar pagamento</button>}</div>)}</div></section>
      {payment && <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4"><form onSubmit={pay} className="w-full max-w-md space-y-3 rounded-2xl border border-border bg-card p-5"><h2 className="font-display text-xl font-black">Informar pagamento</h2><p className="text-sm text-muted-foreground">Comissão: {formatKz(payment.amount)}</p><input required type="date" className={input} value={paymentForm.paidOn} onChange={e=>setPaymentForm({...paymentForm,paidOn:e.target.value})}/><input required className={input} placeholder="Banco / método" value={paymentForm.method} onChange={e=>setPaymentForm({...paymentForm,method:e.target.value})}/><input className={input} placeholder="Referência" value={paymentForm.reference} onChange={e=>setPaymentForm({...paymentForm,reference:e.target.value})}/><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={e=>setPaymentForm({...paymentForm,proof:e.target.files?.[0]??null})}/><div className="flex gap-2"><button type="button" onClick={()=>setPayment(null)} className="flex-1 rounded-xl border border-border py-2">Cancelar</button><button disabled={proofBusy} className="flex-1 rounded-xl bg-primary py-2 font-bold text-primary-foreground">{proofBusy?"A enviar…":"Enviar"}</button></div></form></div>}
    </main>
  </div>
}

function PaymentDetail({label,value}:{label:string|null,value:string|null|undefined}){return <div className="rounded-xl border border-border bg-background p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 break-words text-sm font-semibold">{value||"Não configurado"}</p></div>}
function Stat({label,value}:{label:string,value:number}){return <div className="rounded-2xl border border-border bg-card p-4"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 font-display text-2xl font-black">{value}</p></div>}
function Shell({children}:{children:React.ReactNode}){return <div className="min-h-screen bg-background p-6"><div className="mx-auto max-w-2xl rounded-2xl border border-border bg-card p-5">{children}</div></div>}
