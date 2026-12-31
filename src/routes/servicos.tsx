import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { formatKz } from "@/lib/format";
import { useSignedImageUrls } from "@/lib/images";
import { resolveServiceImage, serviceImageByCategory, serviceStartingPrice } from "@/lib/company-service-display";

export const Route = createFileRoute("/servicos")({
  head: () => ({ meta: [
    { title: "Bazar do Bié Serviços — Serviços profissionais ao domicílio" },
    { name: "description", content: "Serviços profissionais para a sua casa, viatura e empresa." },
  ] }),
  component: CompanyServicesPage,
});

type PriceOption = { label: string; billing_unit: "fixo"|"hora"|"dia"|"semana"|"mes"|"execucao"|"a_partir"|"orcamento"; amount: number|null; vehicle_type: "carro"|"motorizada"|"qualquer"|null; wash_type: string|null };
type CompanyService = { id: string; category_id: string|null; title: string; description: string; image_url: string; modalities: string[]; pricing_options: PriceOption[]; price_display_enabled: boolean; custom_quote_required: boolean; category_name?: string|null; isFallback?: boolean };
const fallbackCategories = [
  { id: "limpeza-domestica", name: "Limpeza doméstica", slug: "limpeza-domestica", description: "Limpeza e organização de residências.", image_url: "" },
  { id: "lavandaria", name: "Lavandaria e tratamento de roupas", slug: "lavandaria", description: "Lavagem, secagem e tratamento de roupas.", image_url: "" },
  { id: "cozinha-ao-domicilio", name: "Cozinha ao domicílio", slug: "cozinha-ao-domicilio", description: "Preparação de refeições em casa.", image_url: "" },
  { id: "loucas-cozinha", name: "Louças e organização de cozinhas", slug: "loucas-cozinha", description: "Lavagem de louças e organização.", image_url: "" },
  { id: "jardinagem", name: "Jardinagem e manutenção de quintais", slug: "jardinagem", description: "Manutenção de jardins e quintais.", image_url: "" },
  { id: "limpeza-comercial", name: "Limpeza comercial", slug: "limpeza-comercial", description: "Limpeza de escritórios e estabelecimentos.", image_url: "" },
  { id: "limpeza-profunda", name: "Limpeza profunda de residências", slug: "limpeza-profunda", description: "Limpeza detalhada de residências.", image_url: "" },
  { id: "lavagem-viaturas", name: "Lavagem de viaturas ao domicílio", slug: "lavagem-viaturas", description: "Lavagem de carros e motorizadas.", image_url: "" },
  { id: "cuidados-infantis", name: "Cuidados infantis", slug: "cuidados-infantis", description: "Acompanhamento e cuidados diários de bebés e crianças.", image_url: "https://content.app-sources.com/s/44567968568238561/uploads/Website_Images/Website_pics_Square_1-3476269.jpg?format=webp" },
];
const fallbackServices: CompanyService[] = [
  { id: "fallback-limpeza-casa", category_id: "limpeza-domestica", category_name: "Limpeza doméstica", title: "Limpeza doméstica", description: "Limpeza regular e organização de casas, apartamentos e outros espaços residenciais.", image_url: "", modalities: ["Ao domicílio"], pricing_options: [], price_display_enabled: true, custom_quote_required: false, isFallback: true },
  { id: "fallback-lavandaria", category_id: "lavandaria", category_name: "Lavandaria e tratamento de roupas", title: "Lavandaria e tratamento de roupas", description: "Lavagem, secagem, passagem e tratamento de roupas.", image_url: "", modalities: ["Recolha e entrega a combinar"], pricing_options: [], price_display_enabled: true, custom_quote_required: false, isFallback: true },
  { id: "fallback-cozinha", category_id: "cozinha-ao-domicilio", category_name: "Cozinha ao domicílio", title: "Cozinha ao domicílio", description: "Preparação de refeições e apoio nas tarefas de cozinha na residência do cliente.", image_url: "", modalities: ["Ao domicílio"], pricing_options: [], price_display_enabled: true, custom_quote_required: false, isFallback: true },
  { id: "fallback-loucas", category_id: "loucas-cozinha", category_name: "Louças e organização de cozinhas", title: "Lavagem de louças e organização de cozinhas", description: "Lavagem de louças, limpeza de bancadas e organização da cozinha.", image_url: "", modalities: ["Ao domicílio"], pricing_options: [], price_display_enabled: true, custom_quote_required: false, isFallback: true },
  { id: "fallback-jardinagem", category_id: "jardinagem", category_name: "Jardinagem e manutenção de quintais", title: "Jardinagem e manutenção de quintais", description: "Manutenção de jardins, corte de relva, limpeza e organização de quintais.", image_url: "", modalities: ["Ao domicílio"], pricing_options: [], price_display_enabled: true, custom_quote_required: false, isFallback: true },
  { id: "fallback-limpeza-comercial", category_id: "limpeza-comercial", category_name: "Limpeza comercial", title: "Limpeza de escritórios e estabelecimentos comerciais", description: "Limpeza e manutenção de escritórios, lojas e outros espaços comerciais.", image_url: "", modalities: ["No estabelecimento"], pricing_options: [], price_display_enabled: true, custom_quote_required: false, isFallback: true },
  { id: "fallback-limpeza-profunda", category_id: "limpeza-profunda", category_name: "Limpeza profunda de residências", title: "Limpeza profunda de residências", description: "Limpeza detalhada de cozinhas, casas de banho, quartos e áreas de difícil acesso.", image_url: "", modalities: ["Ao domicílio"], pricing_options: [], price_display_enabled: true, custom_quote_required: false, isFallback: true },
  { id: "fallback-lavagem-carros", category_id: "lavagem-viaturas", category_name: "Lavagem de viaturas ao domicílio", title: "Lavagem de carros ao domicílio", description: "Lavagem exterior, limpeza interior e limpeza completa de carros no local indicado.", image_url: "", modalities: ["Ao domicílio"], pricing_options: [], price_display_enabled: true, custom_quote_required: false, isFallback: true },
  { id: "fallback-lavagem-motos", category_id: "lavagem-viaturas", category_name: "Lavagem de viaturas ao domicílio", title: "Lavagem de motorizadas ao domicílio", description: "Lavagem e limpeza de motorizadas no local indicado pelo cliente.", image_url: "", modalities: ["Ao domicílio"], pricing_options: [], price_display_enabled: true, custom_quote_required: false, isFallback: true },
  { id: "fallback-baba", category_id: "cuidados-infantis", category_name: "Cuidados infantis", title: "Serviço de Babá", description: "Cuidados e acompanhamento de bebés e crianças ao domicílio, com atenção à alimentação, higiene, segurança e rotina diária.", image_url: "https://content.app-sources.com/s/44567968568238561/uploads/Website_Images/Website_pics_Square_1-3476269.jpg?format=webp", modalities: ["Ao domicílio", "Diária"], pricing_options: [{ label: "Diária", billing_unit: "dia", amount: 7900, vehicle_type: null, wash_type: null }], price_display_enabled: true, custom_quote_required: false, isFallback: true },
];
const input = "min-h-11 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary";
const billing: Record<string,string> = { fixo:"Preço fixo", hora:"Por hora", dia:"Por dia", semana:"Por semana", mes:"Por mês", execucao:"Por execução", a_partir:"A partir de", orcamento:"Orçamento personalizado" };
function priceLabel(s: CompanyService) {
  const price = serviceStartingPrice(s);
  if (price === null) return "Preço sob consulta";
  return /bab[aá]/i.test(s.title) ? `A partir de ${formatKz(price)} / diária` : `A partir de ${formatKz(price)}`;
}
function CompanyServicesPage() {
  const [category,setCategory]=useState("todas");
  const categories=useQuery({queryKey:["company-service-categories"],queryFn:async()=>{
    const {data,error}=await (supabase as any).from("service_categories").select("id,name,slug,description,image_url").eq("active",true).order("sort_order").order("name");
    if(error || !data?.length) return fallbackCategories; return data;
  }});
  const services=useQuery({queryKey:["company-services-public"],queryFn:async()=>{
    const {data,error}=await (supabase as any).from("company_services_catalog").select("id,category_id,title,description,image_url,modalities,pricing_options,price_display_enabled,custom_quote_required,category_name").eq("active",true).order("sort_order").order("title");
    if(error || !data?.length) return fallbackServices;
    return data as CompanyService[];
  }});
  const selectedCategoryName=(categories.data??[]).find((c:any)=>c.id===category)?.name;
  const visible=(services.data??[]).filter(s=>category==="todas"||s.category_id===category||s.category_name===selectedCategoryName).map(s=>({...s,image_url:resolveServiceImage(s)}));
  const imagePaths=[...(categories.data??[]).map((x:any)=>x.image_url),...(services.data??[]).map((x:any)=>x.image_url)].filter((x:string)=>x&&!x.startsWith("http"));
  const {data:imageUrls}=useSignedImageUrls(imagePaths);
  return <div className="min-h-screen bg-background"><SiteHeader/>
    <main className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:py-12">
      <section className="relative isolate overflow-hidden rounded-[2rem] bg-slate-950 px-6 py-12 text-white shadow-xl sm:px-10 sm:py-20">
        <div aria-hidden="true" className="absolute inset-0 z-0 bg-cover bg-center" style={{ backgroundImage: `url("${serviceImageByCategory["limpeza-domestica"]}")` }}/>
        <div aria-hidden="true" className="absolute inset-0 z-10 bg-gradient-to-r from-slate-950/75 via-slate-950/45 to-slate-950/15"/>
        <div aria-hidden="true" className="absolute inset-0 z-10 bg-gradient-to-t from-slate-950/35 via-transparent to-slate-950/5"/>
        <div className="relative z-20 max-w-2xl"><span className="inline-flex items-center gap-2 rounded-full border border-white/35 bg-slate-950/45 px-3 py-1.5 text-xs font-bold tracking-wide shadow-sm backdrop-blur-sm">BAZAR DO BIÉ SERVIÇOS</span>
          <h1 className="mt-5 font-display text-3xl font-black leading-tight sm:text-5xl">Serviços profissionais para a sua casa, viatura e empresa.</h1>
          <p className="mt-4 max-w-xl text-sm leading-7 text-white/75 sm:text-base">Uma equipa organizada para cuidar das tarefas do dia a dia. Escolha o serviço, envie o pedido e a nossa equipa entrará em contacto para confirmar os detalhes e a disponibilidade.</p>
          <a href="#catalogo" className="mt-7 inline-flex min-h-12 items-center gap-2 rounded-xl bg-white px-5 font-bold text-slate-950">Explorar serviços <ArrowRight className="h-4 w-4"/></a>
        </div>
      </section>
      <section id="catalogo" className="space-y-5">
        <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Catálogo de serviços</p><h2 className="mt-1 font-display text-2xl font-black sm:text-3xl">O que precisa de resolver?</h2><p className="mt-2 text-sm text-muted-foreground">Todos os serviços são prestados, coordenados e acompanhados pelo Bazar do Bié Serviços.</p></div>
        <div className="flex gap-2 overflow-x-auto pb-2">{[{id:"todas",name:"Todos"},...(categories.data??[])].map(c=><button key={c.id} onClick={()=>setCategory(c.id)} className={"inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold "+(category===c.id?"border-primary bg-primary text-primary-foreground":"border-border bg-card hover:border-primary/40")}>{c.image_url&&<img src={c.image_url.startsWith("http")?c.image_url:(imageUrls??{})[c.image_url]??""} alt="" className="h-6 w-6 rounded-full object-cover"/>}{c.name}</button>)}</div>
        {categories.isLoading||services.isLoading?<p className="py-10 text-center text-sm text-muted-foreground">A carregar o catálogo…</p>:visible.length===0?<div className="rounded-2xl border border-dashed border-border p-10 text-center"><h3 className="mt-3 font-bold">Estamos a preparar o catálogo</h3><p className="mt-1 text-sm text-muted-foreground">Novos serviços serão apresentados aqui em breve.</p></div>:
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{visible.map(s=><article key={s.id} className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          {s.image_url?<img src={s.image_url.startsWith("http")?s.image_url:(imageUrls??{})[s.image_url]??""} alt={s.title} loading="lazy" className="h-48 w-full object-cover"/>:<div role="img" aria-label={`Equipa Bazar do Bié: ${s.title}`} className="h-48 w-full bg-cover bg-no-repeat" style={{ backgroundImage: 'url("https://gcdn.picsart.com/0de0296d-43e6-4a9a-821b-a1a203578075.png")', backgroundSize: "500% auto", backgroundPosition: ({"fallback-limpeza-casa":"0% 0%","fallback-lavandaria":"25% 0%","fallback-cozinha":"50% 0%","fallback-loucas":"75% 0%","fallback-jardinagem":"100% 0%","fallback-limpeza-comercial":"0% 100%","fallback-limpeza-profunda":"25% 100%","fallback-lavagem-carros":"50% 100%","fallback-lavagem-motos":"75% 100%" } as Record<string,string>)[s.id] ?? "0% 0%" }}/>}
          <div className="space-y-3 p-4"><p className="text-xs font-bold uppercase tracking-wider text-primary">{s.category_name??"Serviços"}</p><h3 className="font-display text-xl font-black">{s.title}</h3><p className="line-clamp-4 min-h-20 whitespace-pre-line text-sm leading-6 text-muted-foreground">{s.description}</p>
            <p className="font-display text-lg font-black text-primary">{priceLabel(s)}</p>
            {s.modalities?.length>0&&<div className="flex flex-wrap gap-1.5">{s.modalities.slice(0,4).map(m=><span key={m} className="rounded-full bg-secondary px-2.5 py-1 text-xs">{m}</span>)}</div>}
            <a href={`https://wa.me/244931243054?text=${encodeURIComponent("Olá, gostaria de negociar o serviço: "+s.title+". Vi que o preço inicial é "+priceLabel(s)+". Podem informar-me sobre as condições, disponibilidade e preço final?")}`} target="_blank" rel="noreferrer" className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground">Negociar pelo WhatsApp <ArrowRight className="h-4 w-4"/></a>
          </div></article>)}</div>}
      </section>
      <section className="grid gap-4 rounded-2xl border border-border bg-card p-5 sm:grid-cols-3 sm:p-7">{[{title:"Pedido recebido",desc:"Registamos os detalhes da sua necessidade."},{title:"Análise e orçamento",desc:"A equipa avalia o serviço, o preço e a disponibilidade."},{title:"Confirmação e execução",desc:"Só após confirmação combinamos a realização do serviço."}].map((s,i)=><div key={s.title} className="flex gap-3"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary"/><div><p className="font-bold">{i+1}. {s.title}</p><p className="mt-1 text-sm leading-5 text-muted-foreground">{s.desc}</p></div></div>)}</section>
    </main><SiteFooter/></div>;
}
