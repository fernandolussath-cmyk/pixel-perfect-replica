import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, Bike, CalendarClock, ShieldAlert, ShieldCheck, UserRound, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/bazar-seguro/verificar/$token")({
  head: () => ({ meta: [{ title: "Verificação de cartão — Bazar Seguro" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: VerifyBazarSeguroCard,
});

type Verification = {
  found: boolean;
  is_valid: boolean;
  card_status: string;
  subject_type: string | null;
  display_name: string | null;
  municipality: string | null;
  vehicle_description: string | null;
  issued_at: string | null;
  expires_at: string | null;
  card_code: string | null;
};

function dateLabel(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("pt-AO", { dateStyle: "long", timeZone: "Africa/Luanda" }).format(new Date(value));
}

function VerifyBazarSeguroCard() {
  const { token } = Route.useParams();
  const verification = useQuery<Verification>({
    queryKey: ["bazar-seguro-verify", token],
    enabled: /^[0-9a-f-]{36}$/i.test(token),
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("verify_safety_card", { p_token: token });
      if (error) throw error;
      return Array.isArray(data) ? data[0] : data;
    },
    retry: 1,
  });
  const result = verification.data;
  const active = result?.found && result.is_valid;

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#081321] px-4 py-8 text-white">
      <section className="w-full max-w-lg overflow-hidden rounded-3xl border border-white/10 bg-[#102139] shadow-2xl">
        <header className="border-b border-white/10 bg-[#0c192b] p-6">
          <div className="flex items-center gap-3"><div className="grid h-12 w-12 place-items-center rounded-2xl bg-orange-500 text-slate-950"><ShieldCheck className="h-7 w-7"/></div><div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-orange-300">Bazar do Bié</p><h1 className="text-2xl font-black">Bazar Seguro</h1></div></div>
          <p className="mt-3 text-sm text-slate-300">Consulta de autenticidade e validade do cartão.</p>
        </header>
        <div className="p-6">
          {verification.isLoading ? <div className="py-10 text-center text-sm text-slate-300">A verificar o cartão no sistema…</div>
          : verification.isError ? <div className="rounded-2xl border border-red-400/20 bg-red-400/10 p-5 text-center"><ShieldAlert className="mx-auto mb-2 h-8 w-8 text-red-300"/><h2 className="font-bold">Verificação indisponível</h2><p className="mt-2 text-sm text-slate-300">Não foi possível contactar o sistema. Tenta novamente com ligação à internet.</p></div>
          : !result?.found ? <div className="rounded-2xl border border-red-400/20 bg-red-400/10 p-5 text-center"><XCircle className="mx-auto mb-2 h-9 w-9 text-red-300"/><h2 className="font-bold">Cartão não encontrado</h2><p className="mt-2 text-sm text-slate-300">Este código não corresponde a um cartão emitido pelo Bazar Seguro.</p></div>
          : <div className="space-y-5">
            <div className={"rounded-2xl border p-4 text-center " + (active ? "border-emerald-400/30 bg-emerald-400/10" : "border-red-400/30 bg-red-400/10")}>
              {active ? <BadgeCheck className="mx-auto mb-2 h-10 w-10 text-emerald-300"/> : <ShieldAlert className="mx-auto mb-2 h-10 w-10 text-red-300"/>}
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-300">Estado do cartão</p>
              <h2 className="mt-1 text-2xl font-black">{active ? "CARTÃO VÁLIDO" : result.card_status === "expirado" ? "CARTÃO EXPIRADO" : result.card_status === "revogado" ? "CARTÃO BLOQUEADO" : result.card_status === "suspenso" ? "CARTÃO SUSPENSO" : result.card_status === "nao_encontrado" ? "CARTÃO NÃO ENCONTRADO" : "CARTÃO SUBSTITUÍDO"}</h2>
              <p className="mt-1 text-xs text-slate-300">{active ? "Credencial activa no momento da consulta." : "Não aceitar este cartão como credencial activa."}</p>
            </div>
            <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex items-center gap-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-white/10">{result.subject_type === "motorista" ? <Bike className="h-5 w-5"/> : <UserRound className="h-5 w-5"/>}</div><div><p className="text-[10px] uppercase tracking-wider text-slate-400">Titular registado</p><p className="font-bold">{result.display_name}</p><p className="text-xs text-slate-300">{result.subject_type === "motorista" ? "Motorista" : "Passageiro"} · {result.municipality || "Município não indicado"}</p></div></div>
              {result.vehicle_description && <div className="border-t border-white/10 pt-3"><p className="text-[10px] uppercase tracking-wider text-slate-400">Veículo associado</p><p className="mt-1 text-sm font-semibold">{result.vehicle_description}</p></div>}
              <div className="grid grid-cols-2 gap-3 border-t border-white/10 pt-3"><div><p className="text-[10px] uppercase tracking-wider text-slate-400">Emissão</p><p className="mt-1 text-sm font-semibold">{dateLabel(result.issued_at)}</p></div><div><p className="text-[10px] uppercase tracking-wider text-slate-400">Validade até</p><p className="mt-1 text-sm font-semibold">{dateLabel(result.expires_at)}</p></div></div>
              <div className="border-t border-white/10 pt-3"><p className="text-[10px] uppercase tracking-wider text-slate-400">Código de identificação</p><p className="mt-1 font-mono text-sm font-bold tracking-widest">{result.card_code}</p></div>
            </div>
            <p className="text-xs leading-5 text-slate-400">Confirma visualmente se a pessoa corresponde ao titular. Esta consulta confirma o estado do cartão, mas não substitui a identificação presencial nem garante, por si só, a segurança da viagem.</p>
          </div>}
          <div className="mt-6 border-t border-white/10 pt-4 text-center"><Link to="/" className="text-xs font-semibold text-orange-300 hover:text-orange-200">Bazar do Bié · Plataforma oficial</Link></div>
        </div>
      </section>
    </main>
  );
}
