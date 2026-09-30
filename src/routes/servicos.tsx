import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { BriefcaseBusiness, MapPin, Phone, PlusCircle, UserRound, Wrench } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { EmptyState } from "@/components/product-grid";
import { useSession, useMySeller } from "@/hooks/use-session";
import { formatKz } from "@/lib/format";
import { uploadProductImage, useSignedImageUrls } from "@/lib/images";
import { useServerFn } from "@tanstack/react-start";
import { createService } from "@/lib/seller.functions";

export const Route = createFileRoute("/servicos")({
  head: () => ({
    meta: [
      { title: "Serviços — Bazar do Bié" },
      { name: "description", content: "Encontre barbeiros, canalizadores, eletricistas, técnicos e outros prestadores de serviços no Bié." },
    ],
  }),
  component: ServicesPage,
});

type Service = {
  id: string;
  title: string;
  category: string;
  description: string;
  price_from: number | null;
  pricing_details: string;
  municipality: string;
  contact_phone: string;
  travel_mode: "desloca" | "recebe_clientes" | "ambos";
  portfolio_urls: string[];
  is_available: boolean;
  availability_note: string;
  working_days: string[];
  working_hours: string;
  service_area: string;
  contact_email: string;
  status: "pendente" | "aprovado" | "rejeitado";
  sellers: { full_name: string; store_name: string | null } | null;
};

const inputClass = "min-h-11 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary";
const travelLabels = {
  desloca: "Desloca-se até ao cliente",
  recebe_clientes: "Recebe clientes no seu local",
  ambos: "Desloca-se e também recebe clientes",
};

function ServicesPage() {
  const qc = useQueryClient();
  const { user } = useSession();
  const { seller } = useMySeller();
  const runCreateService = useServerFn(createService);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Barbearia");
  const [description, setDescription] = useState("");
  const [priceFrom, setPriceFrom] = useState("");
  const [pricingDetails, setPricingDetails] = useState("");
  const [municipality, setMunicipality] = useState(seller?.municipality ?? "Kuito");
  const [contactPhone, setContactPhone] = useState(seller?.phone ?? "");
  const [travelMode, setTravelMode] = useState<Service["travel_mode"]>("ambos");
  const [portfolio, setPortfolio] = useState("");
  const [portfolioFiles, setPortfolioFiles] = useState<File[]>([]);
  const [isAvailable, setIsAvailable] = useState(true);
  const [availabilityNote, setAvailabilityNote] = useState("");
  const [workingDays, setWorkingDays] = useState<string[]>(["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira"]);
  const [workingHours, setWorkingHours] = useState("08:00–17:00");
  const [serviceArea, setServiceArea] = useState("");
  const [contactEmail, setContactEmail] = useState("");

  const services = useQuery({
    queryKey: ["public-services"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("services")
        .select("id,title,category,description,price_from,pricing_details,municipality,contact_phone,travel_mode,portfolio_urls,is_available,availability_note,working_days,working_hours,service_area,contact_email,status,sellers(full_name,store_name)")
        .eq("status", "aprovado")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as Service[];
    },
  });

  const portfolioImagePaths = (services.data ?? []).flatMap((service) =>
    service.portfolio_urls.filter((path) => !/^https?:\/\//i.test(path)),
  );
  const { data: portfolioImageUrls } = useSignedImageUrls(portfolioImagePaths);

  const myServices = useQuery({
    queryKey: ["my-services", seller?.id],
    enabled: !!seller,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("services")
        .select("id,title,category,status,created_at")
        .eq("seller_id", seller!.id)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as Array<{ id: string; title: string; category: string; status: Service["status"]; created_at: string }>;
    },
  });

  async function submitService(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!user || !seller) {
      toast.error("Inicia sessão e cria o teu perfil de vendedor antes de anunciar um serviço.");
      return;
    }
    if (title.trim().length < 2) {
      toast.error("Indica o nome do serviço com pelo menos 2 caracteres.");
      return;
    }
    if (description.trim().length < 10) {
      toast.error("A descrição deve ter pelo menos 10 caracteres. Explica os serviços que prestas e a tua experiência.");
      return;
    }
    if (municipality.trim().length < 2) {
      toast.error("Indica o município onde prestas o serviço.");
      return;
    }
    if (contactPhone.trim().length < 6) {
      toast.error("Indica um número de telefone ou WhatsApp válido.");
      return;
    }
    setBusy(true);
    try {
      const linkedPortfolio = portfolio.split("\n").map((url) => url.trim()).filter((url) => /^https?:\/\//i.test(url));
      if (portfolioFiles.length > 8) throw new Error("Podes anexar no máximo 8 fotografias aos trabalhos.");
      const uploadedPortfolio = await Promise.all(portfolioFiles.map((file) => uploadProductImage(user.id, file)));
      const portfolioUrls = [...linkedPortfolio, ...uploadedPortfolio];
      await runCreateService({ data: {
        title: title.trim(),
        category,
        description: description.trim(),
        priceFrom: priceFrom.trim() ? Number(priceFrom) : null,
        pricingDetails: pricingDetails.trim(),
        municipality: municipality.trim(),
        contactPhone: contactPhone.trim(),
        travelMode,
        portfolioUrls,
        isAvailable,
        availabilityNote: availabilityNote.trim(),
        workingDays,
        workingHours: workingHours.trim(),
        serviceArea: serviceArea.trim(),
        contactEmail: contactEmail.trim(),
      } });
      toast.success("Serviço enviado para revisão. Ficará visível após aprovação.");
      setTitle(""); setDescription(""); setPriceFrom(""); setPricingDetails(""); setPortfolio(""); setPortfolioFiles([]);
      setAvailabilityNote(""); setWorkingDays(["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira"]);
      setWorkingHours("08:00–17:00"); setServiceArea(""); setContactEmail(""); setIsAvailable(true);
      setShowForm(false);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["public-services"] }),
        qc.invalidateQueries({ queryKey: ["my-services", seller.id] }),
      ]);
    } catch (err) {
      const rawMessage = err instanceof Error ? err.message : "";
      let message = rawMessage || "Não foi possível enviar o serviço para revisão.";
      // TanStack Start may serialize Zod validation issues as JSON. Show a
      // useful Portuguese message instead of exposing the raw validation object.
      try {
        const parsed = JSON.parse(rawMessage);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const issue = parsed[0] as { message?: string; path?: unknown[] };
          const field = String(issue.path?.[0] ?? "");
          const fieldLabels: Record<string, string> = {
            title: "Verifica o nome do serviço.",
            category: "Seleciona uma área de serviço válida.",
            description: "A descrição deve ter pelo menos 10 caracteres.",
            priceFrom: "Verifica o preço indicado.",
            municipality: "Indica o município onde prestas o serviço.",
            contactPhone: "Indica um número de telefone ou WhatsApp válido.",
            portfolioUrls: "Verifica os links e fotografias do portefólio.",
          };
          message = fieldLabels[field] ?? issue.message ?? message;
        }
      } catch {
        // The error is not a serialized validation issue; keep the original.
      }
      toast.error(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-5 sm:py-7">
        <section className="overflow-hidden rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/15 via-card to-card p-5 sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-primary/30 bg-background/70 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-primary"><BriefcaseBusiness className="h-4 w-4" /> Serviços locais</span>
              <h1 className="mt-4 font-display text-3xl font-black leading-tight sm:text-4xl">O teu talento também tem lugar no Bazar.</h1>
              <p className="mt-3 text-sm leading-6 text-muted-foreground sm:text-base">Encontra profissionais, vê os seus trabalhos, compara preços e contacta diretamente. De barbeiros e costureiras a eletricistas, canalizadores e técnicos.</p>
            </div>
            <button onClick={() => setShowForm((v) => !v)} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-extrabold text-primary-foreground">
              <PlusCircle className="h-4 w-4" /> {showForm ? "Fechar formulário" : "Anunciar um serviço"}
            </button>
          </div>
        </section>

        {showForm && (
          <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
            <h2 className="font-display text-xl font-black">Perfil do prestador de serviços</h2>
            <p className="mt-1 text-sm text-muted-foreground">Preenche os dados para os clientes saberem o que fazes, os teus preços e onde trabalhas.</p>
            {!user ? (
              <div className="mt-4 rounded-xl border border-border p-4 text-sm">Para anunciar, primeiro <Link to="/auth" className="font-bold text-primary underline">inicia sessão ou cria uma conta</Link>.</div>
            ) : !seller ? (
              <div className="mt-4 rounded-xl border border-border p-4 text-sm">Ainda não tens perfil de vendedor associado à tua conta. Abre o <Link to="/painel" className="font-bold text-primary underline">teu painel</Link> para concluir o perfil e volta aqui.</div>
            ) : (
              <form onSubmit={submitService} className="mt-5 grid gap-4 sm:grid-cols-2">
                <label className="space-y-1.5 text-sm font-semibold">Nome do serviço ou profissional<input required maxLength={100} className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Barbeiro Domingos" /></label>
                <label className="space-y-1.5 text-sm font-semibold">Área de serviço<select className={inputClass} value={category} onChange={(e) => setCategory(e.target.value)}>{["Barbearia","Beleza e estética","Canalização","Electricidade","Costura","Reparação de telemóveis","Informática e tecnologia","Construção","Limpeza","Transporte","Fotografia e vídeo","Explicações","Outro"].map((v) => <option key={v}>{v}</option>)}</select></label>
                <label className="space-y-1.5 text-sm font-semibold sm:col-span-2">Descrição e experiência<textarea required minLength={10} rows={4} className={inputClass} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Descreve os serviços que prestas, a tua experiência e o que te distingue." /></label>
                <label className="space-y-1.5 text-sm font-semibold">Preço inicial (Kz, opcional)<input type="number" min="0" className={inputClass} value={priceFrom} onChange={(e) => setPriceFrom(e.target.value)} placeholder="Ex.: 2500" /></label>
                <label className="space-y-1.5 text-sm font-semibold">Detalhes dos preços<input className={inputClass} value={pricingDetails} onChange={(e) => setPricingDetails(e.target.value)} placeholder="Ex.: corte normal 2.500 Kz; barba 1.000 Kz" /></label>
                <label className="space-y-1.5 text-sm font-semibold">Município<input required className={inputClass} value={municipality} onChange={(e) => setMunicipality(e.target.value)} placeholder="Ex.: Kuito" /></label>
                <label className="space-y-1.5 text-sm font-semibold">Contacto telefónico / WhatsApp<input required type="tel" className={inputClass} value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} placeholder="+244 ..." /></label>
                <label className="space-y-1.5 text-sm font-semibold">Deslocação<select className={inputClass} value={travelMode} onChange={(e) => setTravelMode(e.target.value as Service["travel_mode"])}><option value="desloca">Vou até ao cliente</option><option value="recebe_clientes">Recebo clientes no meu local</option><option value="ambos">Faço os dois</option></select></label>
                <label className="space-y-1.5 text-sm font-semibold">Zona de atendimento<input className={inputClass} value={serviceArea} onChange={(e) => setServiceArea(e.target.value)} placeholder="Ex.: Kuito e arredores" /></label>
                <div className="space-y-2 sm:col-span-2">
                  <p className="text-sm font-semibold">Disponibilidade para novos clientes</p>
                  <label className="flex items-center gap-3 rounded-xl border border-border p-3 text-sm"><input type="checkbox" checked={isAvailable} onChange={(e) => setIsAvailable(e.target.checked)} className="h-4 w-4" /> Estou a aceitar novos pedidos de serviço</label>
                  <label className="block space-y-1.5 text-sm font-semibold">Nota sobre disponibilidade (opcional)<input className={inputClass} value={availabilityNote} onChange={(e) => setAvailabilityNote(e.target.value)} placeholder="Ex.: marcar com 1 dia de antecedência" /></label>
                </div>
                <fieldset className="space-y-2 sm:col-span-2"><legend className="text-sm font-semibold">Dias de atendimento habituais</legend><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{["Segunda-feira","Terça-feira","Quarta-feira","Quinta-feira","Sexta-feira","Sábado","Domingo"].map((day) => <label key={day} className="flex items-center gap-2 rounded-lg border border-border p-2 text-xs"><input type="checkbox" checked={workingDays.includes(day)} onChange={(e) => setWorkingDays((old) => e.target.checked ? [...old, day] : old.filter((v) => v !== day))} />{day}</label>)}</div></fieldset>
                <label className="space-y-1.5 text-sm font-semibold">Horário habitual<input className={inputClass} value={workingHours} onChange={(e) => setWorkingHours(e.target.value)} placeholder="Ex.: 08:00–17:00" /></label>
                <label className="space-y-1.5 text-sm font-semibold">Email de contacto (opcional)<input type="email" className={inputClass} value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} placeholder="nome@email.com" /></label>
                <label className="space-y-1.5 text-sm font-semibold sm:col-span-2">Fotografias dos trabalhos realizados (até 8)<input type="file" accept="image/jpeg,image/png,image/webp" multiple className={inputClass+" pt-2"} onChange={(e) => { const files = Array.from(e.target.files ?? []); if (files.length > 8) { toast.error("Podes selecionar no máximo 8 fotografias."); e.target.value = ""; setPortfolioFiles([]); return; } setPortfolioFiles(files); }} /><span className="block text-xs font-normal text-muted-foreground">JPG, PNG ou WEBP, até 5 MB por fotografia. Selecionadas: {portfolioFiles.length}.</span></label>
                <label className="space-y-1.5 text-sm font-semibold sm:col-span-2">Links adicionais para trabalhos (opcional)<textarea rows={2} className={inputClass} value={portfolio} onChange={(e) => setPortfolio(e.target.value)} placeholder="https://... (um link por linha)" /><span className="block text-xs font-normal text-muted-foreground">Também podes adicionar links públicos para portefólio ou redes sociais.</span></label>
                <p className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs leading-5 text-muted-foreground sm:col-span-2">Por segurança e qualidade, cada serviço é revisto pela equipa antes de aparecer publicamente.</p>
                <div className="sm:col-span-2"><button disabled={busy} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">{busy ? "A enviar…" : "Enviar serviço para revisão"}</button></div>
              </form>
            )}
          </section>
        )}

        {seller && <section className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-5">
          <h2 className="font-display text-lg font-black">Os meus anúncios de serviços</h2>
          {myServices.isLoading ? <p className="text-sm text-muted-foreground">A carregar os teus anúncios…</p> : myServices.isError ? <p className="text-sm text-muted-foreground">Não foi possível carregar o estado dos teus anúncios.</p> : myServices.data?.length ? <div className="space-y-2">{myServices.data.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3"><div><p className="font-semibold">{item.title}</p><p className="text-xs text-muted-foreground">{item.category} · {new Date(item.created_at).toLocaleDateString("pt-AO")}</p></div><span className={"rounded-full px-3 py-1 text-xs font-bold " + (item.status === "aprovado" ? "bg-emerald-500/10 text-emerald-700" : item.status === "rejeitado" ? "bg-destructive/10 text-destructive" : "bg-amber-500/10 text-amber-700")}>{item.status === "aprovado" ? "Publicado" : item.status === "rejeitado" ? "Rejeitado" : "Em revisão"}</span></div>)}</div> : <p className="text-sm text-muted-foreground">Ainda não enviaste serviços para revisão.</p>}
        </section>}

        <section className="space-y-4">
          <div><h2 className="font-display text-2xl font-black">Profissionais e serviços</h2><p className="mt-1 text-sm text-muted-foreground">Serviços anunciados pela comunidade.</p></div>
          {services.isLoading ? <EmptyState>A carregar serviços…</EmptyState> : services.isError ? <EmptyState>Não foi possível carregar os serviços. A estrutura de serviços precisa de estar criada no Supabase para ativar esta secção.</EmptyState> : services.data?.length ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {services.data.map((service) => (
                <article key={service.id} className="flex flex-col rounded-2xl border border-border bg-card p-4 transition hover:border-primary/40">
                  <div className="flex items-start gap-3"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary"><Wrench className="h-5 w-5" /></span><div className="min-w-0"><span className="text-xs font-bold uppercase tracking-wider text-primary">{service.category}</span><h3 className="mt-1 break-words font-display text-lg font-black">{service.title}</h3><p className="text-xs text-muted-foreground">{service.sellers?.store_name || service.sellers?.full_name || "Prestador local"}</p></div></div>
                  <p className="mt-3 line-clamp-4 flex-1 whitespace-pre-line text-sm leading-6 text-muted-foreground">{service.description}</p>
                  <div className="mt-4 space-y-2 text-sm"><p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-primary" />{service.municipality || "Bié"}</p><p className="flex items-center gap-2"><UserRound className="h-4 w-4 text-primary" />{travelLabels[service.travel_mode]}</p><p className={"text-xs font-bold " + (service.is_available ? "text-emerald-600" : "text-amber-600")}>{service.is_available ? "Aceita novos clientes" : "Temporariamente indisponível"}</p>{service.working_days?.length > 0 && <p className="text-xs text-muted-foreground">Dias: {service.working_days.join(", ")}</p>}{service.working_hours && <p className="text-xs text-muted-foreground">Horário: {service.working_hours}</p>}{service.service_area && <p className="text-xs text-muted-foreground">Atende: {service.service_area}</p>}{service.availability_note && <p className="text-xs text-muted-foreground">{service.availability_note}</p>}{service.price_from !== null && <p className="font-display text-lg font-black text-primary">Desde {formatKz(service.price_from)}</p>}{service.pricing_details && <p className="text-xs text-muted-foreground">{service.pricing_details}</p>}</div>
                  {service.portfolio_urls?.length > 0 && <div className="mt-3 grid grid-cols-3 gap-2">{service.portfolio_urls.slice(0,6).map((url,i) => /^https?:\/\//i.test(url) ? <a key={url} href={url} target="_blank" rel="noreferrer" className="flex min-h-12 items-center justify-center rounded-lg border border-border px-2 py-1 text-center text-xs font-semibold text-primary hover:bg-primary/10">Trabalho {i+1} ↗</a> : portfolioImageUrls?.[url] ? <a key={url} href={portfolioImageUrls[url]} target="_blank" rel="noreferrer" className="block aspect-square overflow-hidden rounded-lg border border-border"><img src={portfolioImageUrls[url]} alt={`Trabalho ${i+1} de ${service.title}`} className="h-full w-full object-cover" loading="lazy" /></a> : null)}</div>}
                  {service.contact_email && <a href={`mailto:${service.contact_email}`} className="mt-2 inline-flex min-h-9 items-center justify-center rounded-xl border border-border px-3 py-2 text-sm font-semibold">Enviar email</a>}
                  <a href={`tel:${service.contact_phone.replace(/[^+\d]/g, "")}`} className="mt-4 inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground"><Phone className="h-4 w-4" /> Contactar {service.contact_phone}</a>
                </article>
              ))}
            </div>
          ) : <EmptyState>Ainda não há serviços anunciados. Sê o primeiro profissional a apresentar o teu trabalho!</EmptyState>}
        </section>
        <section className="rounded-2xl border border-border bg-card/60 p-4 text-sm text-muted-foreground"><strong className="text-foreground">És profissional independente?</strong> Não precisas de ter uma loja nem produtos. Podes divulgar o teu talento, mostrar trabalhos anteriores e explicar se te deslocas até ao cliente.</section>
      </main>
      <SiteFooter />
    </div>
  );
}
