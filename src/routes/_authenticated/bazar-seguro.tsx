import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { BadgeCheck, Bike, CreditCard, RefreshCw, ShieldCheck, UserRound, XCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin } from "@/hooks/use-session";

export const Route = createFileRoute("/_authenticated/bazar-seguro")({
  head: () => ({ meta: [{ title: "Bazar Seguro — Administração" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: BazarSeguroAdmin,
});

const primary = "inline-flex items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-50";
const outline = "inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold disabled:opacity-50";
const input = "h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";

type SubjectType = "passageiro" | "motorista";
type Card = { id: string; subject_type: SubjectType; passenger_id: string | null; driver_id: string | null; status: string; issued_at: string; expires_at: string; token: string; replaced_by: string | null };

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("pt-AO", { dateStyle: "medium", timeZone: "Africa/Luanda" }).format(new Date(value));
}
function cardState(card: Card) {
  if (card.status === "revogado") return "Revogado";
  if (card.status === "renovado") return "Substituído";
  return new Date(card.expires_at).getTime() <= Date.now() ? "Expirado" : "Activo";
}

function BazarSeguroAdmin() {
  const { isAdmin, loading } = useIsAdmin();
  const qc = useQueryClient();
  const [subjectType, setSubjectType] = useState<SubjectType>("passageiro");
  const [subjectId, setSubjectId] = useState("");
  const [busy, setBusy] = useState("");

  const passengers = useQuery({
    queryKey: ["bazar-seguro-passengers"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("mototaxi_passengers")
        .select("id,user_id,full_name,phone,bi_status").eq("bi_status", "verificado").order("full_name");
      if (error) throw error;
      return data ?? [];
    },
  });
  const drivers = useQuery({
    queryKey: ["bazar-seguro-drivers"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("mototaxi_drivers")
        .select("id,full_name,phone,approval_status,bi_status,municipality,vehicle_make,vehicle_model,vehicle_plate")
        .eq("approval_status", "aprovado").eq("bi_status", "verificado").order("full_name");
      if (error) throw error;
      return data ?? [];
    },
  });
  const cards = useQuery<Card[]>({
    queryKey: ["bazar-seguro-cards"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("safety_cards")
        .select("id,subject_type,passenger_id,driver_id,status,issued_at,expires_at,token,replaced_by")
        .order("created_at", { ascending: false }).limit(500);
      if (error) throw error;
      return data ?? [];
    },
  });

  const subjects = subjectType === "passageiro" ? passengers.data ?? [] : (drivers.data ?? []).filter((d: any) => d.approval_status === "aprovado" && d.bi_status === "verificado");
  const selectedSubject = subjects.find((s: any) => s.id === subjectId);
  const currentCards = useMemo(() => cards.data ?? [], [cards.data]);
  const activeCount = currentCards.filter((c) => cardState(c) === "Activo").length;
  const expiredCount = currentCards.filter((c) => cardState(c) === "Expirado").length;
  const expiringCount = currentCards.filter((c) => cardState(c) === "Activo" && new Date(c.expires_at).getTime() - Date.now() < 15 * 86400000).length;

  async function issueCard() {
    if (!subjectId) { toast.error("Selecciona primeiro o titular."); return; }
    setBusy("emitir");
    try {
      const { error } = await (supabase as any).rpc("admin_issue_safety_card", { p_subject_type: subjectType, p_subject_id: subjectId });
      if (error) throw error;
      toast.success("Cartão emitido. Validade de 90 dias.");
      await cards.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível emitir o cartão.");
    } finally { setBusy(""); }
  }

  async function renewCard(cardId: string) {
    if (!window.confirm("Renovar este cartão? O QR anterior será substituído e deixará de ser válido.")) return;
    setBusy(cardId);
    try {
      const { error } = await (supabase as any).rpc("admin_renew_safety_card", { p_card_id: cardId });
      if (error) throw error;
      toast.success("Cartão renovado. O QR anterior foi substituído.");
      await cards.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível renovar o cartão.");
    } finally { setBusy(""); }
  }

  async function revokeCard(cardId: string) {
    if (!window.confirm("Bloquear este cartão imediatamente?")) return;
    setBusy(cardId);
    try {
      const { error } = await (supabase as any).rpc("admin_revoke_safety_card", { p_card_id: cardId });
      if (error) throw error;
      toast.success("Cartão bloqueado.");
      await cards.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível bloquear o cartão.");
    } finally { setBusy(""); }
  }

  if (loading) return <main className="mx-auto max-w-6xl p-6">A verificar permissões…</main>;
  if (!isAdmin) return <main className="mx-auto max-w-2xl p-8"><ShieldCheck className="mb-3 h-9 w-9 text-orange-500"/><h1 className="text-2xl font-black">Acesso restrito</h1><p className="mt-2 text-sm text-muted-foreground">Esta área é reservada à administração do Bazar do Bié.</p></main>;

  return (
    <main className="min-h-screen bg-background px-3 py-6 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="rounded-3xl border border-slate-700 bg-[#0c192b] p-6 text-white sm:p-8">
          <div className="flex items-center gap-3"><div className="grid h-12 w-12 place-items-center rounded-2xl bg-orange-500 text-slate-950"><ShieldCheck className="h-7 w-7"/></div><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-orange-300">Bazar do Bié · Mobilidade</p><h1 className="text-3xl font-black">Bazar Seguro</h1></div></div>
          <p className="mt-4 max-w-2xl text-sm leading-6 text-slate-300">Gestão de cartões de identificação de passageiros e motoristas. Cada cartão tem QR individual e validade de 90 dias.</p>
        </header>

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-border bg-card p-4"><CreditCard className="mb-2 h-5 w-5 text-orange-500"/><p className="text-2xl font-black">{currentCards.length}</p><p className="text-xs text-muted-foreground">Cartões emitidos</p></div>
          <div className="rounded-2xl border border-border bg-card p-4"><BadgeCheck className="mb-2 h-5 w-5 text-emerald-600"/><p className="text-2xl font-black">{activeCount}</p><p className="text-xs text-muted-foreground">Activos</p></div>
          <div className="rounded-2xl border border-border bg-card p-4"><RefreshCw className="mb-2 h-5 w-5 text-amber-600"/><p className="text-2xl font-black">{expiringCount}</p><p className="text-xs text-muted-foreground">Vencem em 15 dias</p></div>
          <div className="rounded-2xl border border-border bg-card p-4"><XCircle className="mb-2 h-5 w-5 text-red-600"/><p className="text-2xl font-black">{expiredCount}</p><p className="text-xs text-muted-foreground">Expirados</p></div>
        </section>

        <section className="rounded-2xl border border-border bg-card p-5">
          <h2 className="text-lg font-black">Emitir novo cartão</h2>
          <p className="mt-1 text-sm text-muted-foreground">Motoristas só podem receber cartão depois de aprovados pela administração.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-[180px_1fr_auto]">
            <select className={input} value={subjectType} onChange={(e) => { setSubjectType(e.target.value as SubjectType); setSubjectId(""); }}>
              <option value="passageiro">Passageiro</option><option value="motorista">Motorista aprovado</option>
            </select>
            <select className={input} value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
              <option value="">Seleccionar titular…</option>
              {subjects.map((s: any) => <option key={s.id} value={s.id}>{s.full_name} · {s.phone}</option>)}
            </select>
            <button className={primary} onClick={() => void issueCard()} disabled={!!busy || !subjectId}>Emitir cartão</button>
          </div>
          {selectedSubject && <p className="mt-3 text-xs text-muted-foreground">Titular: {selectedSubject.full_name} · {selectedSubject.municipality ?? "Município não indicado"}</p>}
          {(passengers.isError || drivers.isError || cards.isError) && <p className="mt-3 text-sm text-red-600">Não foi possível carregar todos os dados. Confirma se a migração Bazar Seguro já foi aplicada.</p>}
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-black">Cartões e validade</h2><button className={outline} onClick={() => void Promise.all([cards.refetch(), passengers.refetch(), drivers.refetch()])}><RefreshCw className="h-4 w-4"/> Actualizar</button></div>
          {cards.isLoading ? <p className="p-6 text-sm text-muted-foreground">A carregar cartões…</p> : currentCards.length === 0 ? <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Ainda não foram emitidos cartões.</div> : currentCards.map((card) => {
            const person = card.subject_type === "passageiro" ? (passengers.data ?? []).find((p: any) => p.id === card.passenger_id) : (drivers.data ?? []).find((d: any) => d.id === card.driver_id);
            const state = cardState(card);
            const verifyUrl = typeof window !== "undefined" ? window.location.origin + "/bazar-seguro/verificar/" + card.token : "";
            const qrUrl = "https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=8&data=" + encodeURIComponent(verifyUrl);
            return <article key={card.id} className="grid gap-4 rounded-2xl border border-border bg-card p-4 sm:grid-cols-[1fr_180px]">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-bold">{card.subject_type === "passageiro" ? "Passageiro" : "Motorista"}</span><span className={"rounded-full px-2.5 py-1 text-xs font-bold " + (state === "Activo" ? "bg-emerald-500/10 text-emerald-700" : "bg-red-500/10 text-red-700")}>{state}</span></div>
                <h3 className="mt-2 truncate font-bold">{person?.full_name ?? "Titular não encontrado"}</h3>
                <p className="text-sm text-muted-foreground">{person?.phone ?? "—"} · {person?.municipality ?? "—"}</p>
                <p className="mt-3 text-xs text-muted-foreground">Emitido: {dateLabel(card.issued_at)} · Expira: {dateLabel(card.expires_at)}</p>
                <p className="mt-1 text-xs text-muted-foreground">Código: {card.id.slice(0, 8).toUpperCase()}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button className={outline} onClick={() => void renewCard(card.id)} disabled={!!busy || card.status !== "activo"}><RefreshCw className="h-4 w-4"/> Renovar</button>
                  <button className={outline} onClick={() => void revokeCard(card.id)} disabled={!!busy || card.status !== "activo"}><XCircle className="h-4 w-4"/> Bloquear</button>
                  {verifyUrl && <a className={outline} href={verifyUrl} target="_blank" rel="noreferrer">Verificação pública</a>}
                </div>
              </div>
              {verifyUrl && <div className="flex flex-col items-center justify-center rounded-xl bg-white p-3"><img src={qrUrl} alt="QR de verificação do cartão" width="150" height="150"/><span className="mt-2 text-[10px] font-bold uppercase tracking-wider text-slate-600">Bazar Seguro</span></div>}
            </article>;
          })}
        </section>
        <p className="text-xs leading-5 text-muted-foreground">Nota: o estado do cartão é verificado no servidor. A leitura do QR não substitui a conferência visual da fotografia e da identidade do titular.</p>
      </div>
    </main>
  );
}
