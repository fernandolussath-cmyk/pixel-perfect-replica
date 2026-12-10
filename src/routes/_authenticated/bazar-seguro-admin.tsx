import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { ShieldCheck, RefreshCw, ScanLine, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SafetyCard, SafetyPublicDetails, safetyDate, printSafetyCard } from "@/components/safety-card";
import { getAdminSafetyCards, manageSafetyCard } from "@/lib/safety-card.functions";
import { safetyStates, type ManageCardInput, type OwnerSafetyCard } from "@/lib/safety-card.schemas";
import { ManualHolderForm, ManualHolderList } from "@/components/safety-manual-holders";
import { useMunicipalities } from "@/lib/queries";
import { NOINDEX, seoHead, SITE_URL } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/bazar-seguro-admin")({
  head: () => {
    const head = seoHead({
      path: "/bazar-seguro-admin",
      title: "Gestão Cartões Seguro — Bazar do Bié",
      description: "Administração dos cartões de identificação Cartões Seguro.",
    });
    return { ...head, meta: [...head.meta, NOINDEX] };
  },
  component: SafetyAdmin,
});

function SafetyAdmin() {
  const load = useServerFn(getAdminSafetyCards);
  const manage = useServerFn(manageSafetyCard);
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ["admin-safety-cards"], queryFn: () => load() });
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("");
  const [province, setProvince] = useState("");
  const [municipality, setMunicipality] = useState("");
  const locationCatalog = useMunicipalities();
  const allMunicipalities = locationCatalog.data ?? [];
  const provinces = [...new Set(allMunicipalities.map((item) => item.province))].sort((a, b) => a.localeCompare(b, "pt"));
  const provinceMunicipalities = allMunicipalities
    .filter((item) => !province || item.province === province)
    .sort((a, b) => a.name.localeCompare(b.name, "pt"));
  const provinceByMunicipality = new Map(allMunicipalities.map((item) => [item.name, item.province]));
  const [source, setSource] = useState("");
  const [detail, setDetail] = useState<(Omit<OwnerSafetyCard, "token"> & { id: string; token?: string | undefined }) | null>(null);
  const [busy, setBusy] = useState(false);
  async function act(input: ManageCardInput) {
    if (!window.confirm(`Confirmar ${input.action} cartão?`)) return;
    setBusy(true);
    try {
      await manage({ data: input });
      setDetail(null);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-safety-cards"] }),
        qc.invalidateQueries({ queryKey: ["my-safety-cards"] }),
      ]);
      toast.success("Cartão actualizado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível actualizar.");
    } finally {
      setBusy(false);
    }
  }
  const data = query.data;
  const visible = (data?.cards ?? []).filter(
    (card) =>
      (!category || card.category === category) &&
      (!status || card.status === status) &&
      (!province || provinceByMunicipality.get(card.municipality ?? "") === province) &&
      (!municipality || card.municipality === municipality) &&
      (!source || card.holder_source === source),
  );
  const refresh = () => qc.invalidateQueries({ queryKey: ["admin-safety-cards"] });
  const activeManualHolders = new Set(
    (data?.cards ?? [])
      .filter((c) => c.holder_source === "presencial" && ["ACTIVO", "BLOQUEADO"].includes(c.status) && c.holder_id)
      .map((c) => c.holder_id as string),
  );
  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="flex items-center gap-2 font-display text-2xl font-bold">
          <ShieldCheck className="text-primary" /> Gestão Cartões Seguro
        </h1>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link to="/admin">Administração</Link>
          </Button>
          <Button variant="outline" onClick={() => void query.refetch()}>
            <RefreshCw /> Actualizar
          </Button>
        </div>
      </div>
      {query.isPending ? (
        <p>A carregar…</p>
      ) : query.isError ? (
        <p role="alert" className="text-destructive">
          {query.error.message}
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="space-y-1 text-sm">
              Categoria
              <select
                aria-label="Categoria"
                className="h-10 w-full rounded-md border border-input bg-background px-3"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="">Todas</option>
                <option value="passageiro">Passageiro</option>
                <option value="motorista">Motorista</option>
              </select>
            </label>
            <label className="space-y-1 text-sm">
              Estado
              <select
                aria-label="Estado"
                className="h-10 w-full rounded-md border border-input bg-background px-3"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="">Todos</option>
                {safetyStates
                  .filter((s) => s !== "NÃO ENCONTRADO")
                  .map((s) => (
                    <option key={s}>{s}</option>
                  ))}
              </select>
            </label>
            <label className="space-y-1 text-sm">
              Província
              <select
                aria-label="Província"
                className="h-10 w-full rounded-md border border-input bg-background px-3"
                value={province}
                onChange={(e) => {
                  setProvince(e.target.value);
                  setMunicipality("");
                }}
              >
                <option value="">Todas as províncias</option>
                {provinces.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-sm">
              Município
              <select
                aria-label="Município"
                className="h-10 w-full rounded-md border border-input bg-background px-3"
                value={municipality}
                onChange={(e) => setMunicipality(e.target.value)}
                disabled={locationCatalog.isLoading || provinceMunicipalities.length === 0}
              >
                <option value="">{province ? "Todos os municípios" : "Todos os municípios"}</option>
                {provinceMunicipalities.map((item) => (
                  <option key={item.id} value={item.name}>{item.name}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-sm">
              Origem
              <select
                aria-label="Origem"
                className="h-10 w-full rounded-md border border-input bg-background px-3"
                value={source}
                onChange={(e) => setSource(e.target.value)}
              >
                <option value="">Todas</option>
                <option value="conta">Com conta</option>
                <option value="presencial">Presencial</option>
              </select>
            </label>
          </div>
          <section className="space-y-3 border-t border-border pt-5">
            <h2 className="text-lg font-semibold">Cartões ({visible.length})</h2>
            {visible.length === 0 && (
              <p className="text-muted-foreground">Nenhum cartão encontrado.</p>
            )}
            {visible.map((card) => (
              <article
                key={card.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-card p-4"
              >
                <div className="min-w-0">
                  <h3 className="break-words font-semibold">{card.name}</h3>
                  <p className="text-sm text-muted-foreground">
                    {card.category} · {card.municipality}{provinceByMunicipality.get(card.municipality ?? "") ? `, ${provinceByMunicipality.get(card.municipality ?? "")}` : ""} · {card.public_code}
                    {card.holder_source === "presencial" ? " · Presencial" : ""}
                  </p>
                  <p className="text-sm font-bold text-primary">
                    {card.status} · {safetyDate(card.expires_at)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => setDetail(card)}>
                    Detalhes
                  </Button>
                  {!["REVOGADO", "SUBSTITUÍDO"].includes(card.status) && (
                    <>
                      <Button
                        disabled={busy}
                        variant="outline"
                        onClick={() => void act({ action: "renovar", card: card.id })}
                      >
                        Renovar
                      </Button>
                      {card.status !== "BLOQUEADO" && (
                        <Button
                          disabled={busy}
                          variant="outline"
                          onClick={() => void act({ action: "bloquear", card: card.id })}
                        >
                          Bloquear
                        </Button>
                      )}
                      <Button
                        disabled={busy}
                        variant="destructive"
                        onClick={() => void act({ action: "revogar", card: card.id })}
                      >
                        Revogar
                      </Button>
                    </>
                  )}
                </div>
              </article>
            ))}
          </section>
          <section className="space-y-3 border-t border-border pt-5">
            <h2 className="text-lg font-semibold">Titulares elegíveis</h2>
            {data?.holders
              .filter(
                (h) =>
                  (!category || h.category === category) &&
                  (!province || provinceByMunicipality.get(h.municipality) === province) &&
                  (!municipality || h.municipality === municipality),
              )
              .map((holder) => (
                <div
                  key={`${holder.category}-${holder.holder_id}`}
                  className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3"
                >
                  <div>
                    <p className="font-semibold">{holder.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {holder.category} · {holder.municipality}
                    </p>
                  </div>
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void act({
                        action: "emitir",
                        category: holder.category,
                        holder: holder.holder_id,
                      })
                    }
                  >
                    Emitir cartão
                  </Button>
                </div>
              ))}
          </section>
          <section className="space-y-3 border-t border-border pt-5">
            <h2 className="text-lg font-semibold">Titulares presenciais (sem conta)</h2>
            <ManualHolderForm onSaved={refresh} />
            <ManualHolderList
              holders={(data?.manual_holders ?? []).filter(
                (h) =>
                  (!category || h.category === category) &&
                  (!province || h.province === province) &&
                  (!municipality || h.municipality === municipality),
              )}
              activeHolderIds={activeManualHolders}
              busy={busy}
              onIssue={(holder) => void act({ action: "emitir_presencial", holder })}
              onChanged={refresh}
            />
          </section>
        </>
      )}
      {detail && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Detalhes do cartão"
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 p-4"
        >
          <section className="max-h-[85vh] w-full max-w-lg space-y-5 overflow-y-auto rounded-md border border-border bg-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-bold">
                {detail.public_code} · {detail.status}
              </h2>
              <Button variant="outline" onClick={() => setDetail(null)}>
                Fechar
              </Button>
            </div>
            {detail.token ? (
              <>
                <SafetyCard card={detail as OwnerSafetyCard} url={`${SITE_URL}/bazar-seguro/verificar/${detail.token}`} />
                <Button className="w-full" variant="outline" onClick={(event) => printSafetyCard(event.currentTarget.closest("section")?.querySelector(".safety-card") as HTMLElement | null)}>
                  <Printer /> Imprimir / Guardar PDF
                </Button>
              </>
            ) : (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm">O QR Code administrativo ficará disponível depois de aplicar a migração de segurança 0009.</p>
            )}
            <SafetyPublicDetails card={detail} />
            <h3 className="font-semibold">Histórico</h3>
            <ul className="space-y-2 text-sm">
              {data?.events
                .filter((e) => e.card_id === detail.id)
                .map((event, i) => (
                  <li key={i}>
                    {event.event} · {safetyDate(event.created_at)}
                  </li>
                ))}
            </ul>
          </section>
        </div>
      )}
    </main>
  );
}
