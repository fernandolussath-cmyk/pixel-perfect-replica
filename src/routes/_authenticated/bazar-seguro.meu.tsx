import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, Bike, CreditCard, Printer, RefreshCw, ShieldAlert, UserRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/use-session";

export const Route = createFileRoute("/_authenticated/bazar-seguro/meu")({
  head: () => ({ meta: [{ title: "O meu cartão — Bazar Seguro" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: MySafetyCardPage,
});

function formatDate(value: string) {
  return new Intl.DateTimeFormat("pt-AO", { dateStyle: "medium", timeZone: "Africa/Luanda" }).format(new Date(value));
}

function MySafetyCardPage() {
  const { user, loading } = useSession();
  const card = useQuery({
    queryKey: ["my-bazar-safety-card", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("safety_cards")
        .select("id,subject_type,status,token,issued_at,expires_at,passenger_id,driver_id")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const isPassenger = data.subject_type === "passageiro";
      const table = isPassenger ? "mototaxi_passengers" : "mototaxi_drivers";
      const subjectId = isPassenger ? data.passenger_id : data.driver_id;
      const columns = isPassenger
        ? "full_name,bi_status"
        : "full_name,municipality,approval_status,bi_status,vehicle_make,vehicle_model,vehicle_plate";
      const { data: personRow, error: personError } = await (supabase as any).from(table)
        .select(columns).eq("id", subjectId).maybeSingle();
      if (personError) throw personError;
      let person = personRow;
      if (isPassenger && personRow) {
        const { data: profile, error: profileError } = await supabase.from("profiles")
          .select("municipality").eq("id", user!.id).maybeSingle();
        if (profileError) throw profileError;
        person = { ...personRow, municipality: profile?.municipality ?? null };
      }
      return { ...data, person };
    },
  });

  if (loading || card.isLoading) return <main className="mx-auto max-w-3xl p-6">A carregar o teu cartão…</main>;
  if (!user) return <main className="mx-auto max-w-3xl p-6">Inicia sessão para consultar o teu cartão.</main>;
  if (card.isError) return <main className="mx-auto max-w-3xl p-6 text-red-600">Não foi possível carregar o cartão. Tenta novamente mais tarde.</main>;
  if (!card.data) return <main className="mx-auto max-w-3xl space-y-3 p-6"><h1 className="text-2xl font-black">Bazar Seguro</h1><p className="text-sm text-muted-foreground">Ainda não tens um cartão emitido. O cartão é criado automaticamente quando o BI for verificado ou o teu registo de motorista for aprovado.</p></main>;

  const item = card.data;
  const person = item.person;
  const eligible = item.subject_type === "passageiro" ? person?.bi_status === "verificado" : person?.approval_status === "aprovado" && person?.bi_status === "verificado";
  const active = item.status === "activo" && new Date(item.expires_at).getTime() > Date.now() && eligible;
  const verifyUrl = typeof window !== "undefined" ? window.location.origin + "/bazar-seguro/verificar/" + item.token : "";
  const qrUrl = "https://api.qrserver.com/v1/create-qr-code/?size=240x240&margin=8&data=" + encodeURIComponent(verifyUrl);
  const vehicle = [person?.vehicle_make, person?.vehicle_model, person?.vehicle_plate].filter(Boolean).join(" · ");

  return <main className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
    <style>{`@page { size: 85.6mm 54mm; margin: 0; } @media print { body * { visibility: hidden !important; } #bazar-safe-print, #bazar-safe-print * { visibility: visible !important; } #bazar-safe-print { position: fixed; inset: 0; width: 85.6mm; height: 54mm; margin: 0; padding: 4mm; box-shadow: none !important; } .no-print { display: none !important; } }`}</style>
    <div className="no-print flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-orange-600">Bazar do Bié</p><h1 className="text-2xl font-black">O meu cartão Bazar Seguro</h1></div><div className="flex flex-wrap gap-2"><button onClick={() => void card.refetch()} disabled={card.isFetching} className="inline-flex items-center gap-2 rounded-xl border border-border px-4 py-2.5 text-sm font-bold disabled:opacity-50"><RefreshCw className={"h-4 w-4 " + (card.isFetching ? "animate-spin" : "")}/> Actualizar</button><button onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-bold text-black"><Printer className="h-4 w-4"/> Imprimir / Guardar PDF</button></div></div>
    <article id="bazar-safe-print" className="relative grid min-h-[54mm] grid-cols-[1fr_31mm] gap-3 overflow-hidden rounded-xl border-2 border-slate-800 bg-[#0c192b] p-4 text-white shadow-xl">
      <div className="flex min-w-0 flex-col justify-between">
        <div><p className="text-[8px] font-black uppercase tracking-[0.2em] text-orange-300">Bazar do Bié · Mobilidade</p><h2 className="mt-1 text-lg font-black leading-tight">BAZAR SEGURO</h2><p className="mt-1 text-[9px] uppercase tracking-wider text-slate-300">{item.subject_type === "passageiro" ? "Cartão de passageiro" : "Cartão de motorista"}</p></div>
        <div><p className="truncate text-sm font-black">{person?.full_name ?? "Titular registado"}</p><p className="truncate text-[9px] text-slate-300">{person?.municipality ?? "Município não indicado"}</p>{vehicle && <p className="truncate text-[8px] text-slate-300">{vehicle}</p>}</div>
        <div className="text-[8px] text-slate-300"><p>Emitido: {formatDate(item.issued_at)}</p><p>Válido até: {formatDate(item.expires_at)}</p><p className="font-mono tracking-wider">ID {item.id.slice(0, 10).toUpperCase()}</p></div>
      </div>
      <div className="flex flex-col items-center justify-center rounded-lg bg-white p-1.5 text-slate-900"><img src={qrUrl} alt="QR de verificação do cartão" className="h-[27mm] w-[27mm]"/><span className="mt-1 text-[7px] font-black uppercase">Verificar cartão</span></div>
      <div className="absolute bottom-0 left-0 h-1 w-full bg-orange-500"/>
    </article>
    <div className="no-print flex items-center gap-2 rounded-xl border p-3 text-sm">{active ? <BadgeCheck className="h-5 w-5 text-emerald-600"/> : <ShieldAlert className="h-5 w-5 text-red-600"/>}<span>{active ? "Cartão activo. O QR consulta o estado actualizado no servidor." : "Este cartão não está activo. Contacta a administração para regularizar a situação."}</span></div>
    <p className="no-print text-xs text-muted-foreground">Na janela de impressão, escolhe “Guardar como PDF” para obter o ficheiro digital ou imprime em cartão no formato CR80. A validade é de 90 dias. Não partilhes o QR com terceiros.</p>
  </main>;
}
