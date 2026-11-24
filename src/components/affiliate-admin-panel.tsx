import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { CheckCircle2, Clock3, XCircle } from "lucide-react";
import { toast } from "sonner";
import { formatDateTime, formatKz } from "@/lib/format";
import { getAdminAffiliatePayoutRequests, reviewAffiliatePayout } from "@/lib/affiliate.functions";

const button = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold disabled:opacity-50";
const primary = button + " bg-primary text-primary-foreground";
const outline = button + " border border-border bg-background";

export function AffiliateAdminPanel() {
  const qc = useQueryClient();
  const [busyId, setBusyId] = useState("");
  const getRequests = useServerFn(getAdminAffiliatePayoutRequests);
  const review = useServerFn(reviewAffiliatePayout);
  const query = useQuery({
    queryKey: ["admin-affiliate-payout-requests"],
    queryFn: () => getRequests(),
    refetchInterval: 30000,
  });

  async function decide(id: string, decision: "pago" | "rejeitado") {
    const note = window.prompt(
      decision === "rejeitado" ? "Motivo da rejeição do levantamento:" : "Referência ou observação do pagamento (opcional):",
      "",
    ) ?? "";
    if (decision === "rejeitado" && !note.trim()) {
      toast.error("Indica o motivo da rejeição.");
      return;
    }
    setBusyId(id);
    try {
      await review({ data: { requestId: id, decision, adminNote: note } });
      await qc.invalidateQueries({ queryKey: ["admin-affiliate-payout-requests"] });
      toast.success(decision === "pago" ? "Levantamento marcado como pago." : "Levantamento rejeitado; o saldo foi devolvido ao afiliado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível rever o levantamento.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div>
        <h1 className="font-display text-2xl font-black">Programa de afiliados</h1>
        <p className="mt-1 text-sm text-muted-foreground">Analisa os pedidos de levantamento. Uma comissão só fica disponível depois de a entrega ser confirmada pelo Bazar Express.</p>
      </div>
      {query.isLoading ? <p className="text-sm text-muted-foreground">A carregar levantamentos…</p> : query.isError ? (
        <div className="rounded-xl border border-destructive/30 p-3 text-sm text-destructive">
          Não foi possível carregar os levantamentos.
          <button type="button" className="ml-2 underline" onClick={() => void query.refetch()}>Tentar novamente</button>
        </div>
      ) : !(query.data ?? []).length ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Ainda não existem pedidos de levantamento.</p>
      ) : (
        <div className="space-y-3">
          {(query.data ?? []).map((row: any) => (
            <article key={row.id} className="space-y-3 rounded-xl border border-border p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold">{row.affiliate_name}</p>
                  <p className="text-xs text-muted-foreground">Código {row.affiliate_code} · {row.affiliate_phone || "Sem telefone registado"}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(row.requested_at)}</p>
                </div>
                <span className={"rounded-full px-3 py-1 text-xs font-bold " + (row.status === "em_analise" ? "bg-amber-500/10 text-amber-700" : row.status === "pago" ? "bg-emerald-500/10 text-emerald-700" : "bg-destructive/10 text-destructive")}>{row.status === "em_analise" ? "Em análise" : row.status === "pago" ? "Pago" : "Rejeitado"}</span>
              </div>
              <p className="font-display text-2xl font-black text-primary">{formatKz(Number(row.amount_kz))}</p>
              {row.note && <p className="text-sm text-muted-foreground">{row.note}</p>}
              {row.admin_note && <p className="text-sm text-muted-foreground">Nota: {row.admin_note}</p>}
              {row.status === "em_analise" && (
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" disabled={busyId === row.id} onClick={() => void decide(row.id, "pago")} className={primary}><CheckCircle2 className="h-4 w-4"/>Marcar pago</button>
                  <button type="button" disabled={busyId === row.id} onClick={() => void decide(row.id, "rejeitado")} className={outline + " text-destructive"}><XCircle className="h-4 w-4"/>Rejeitar</button>
                </div>
              )}
              {row.status === "em_analise" && <p className="flex items-center gap-1 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5"/>Aguarda validação manual do comprovativo ou pagamento.</p>}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
