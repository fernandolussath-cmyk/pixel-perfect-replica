import { useEffect, useMemo, useState } from "react";
import { Bike, Clock3, RefreshCw, Timer } from "lucide-react";

type DurationAlert = { id: string; ride_request_id: string; started_at: string; threshold_minutes: number; elapsed_minutes: number; admin_status: string; created_at: string };

type Ride = {
  id: string;
  status?: string | null;
  created_at?: string | null;
  accepted_at?: string | null;
  responded_at?: string | null;
  arrived_at?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  passenger_name?: string | null;
  passenger_phone?: string | null;
  pickup_description?: string | null;
  destination_description?: string | null;
  fare_estimate_kz?: number | null;
  vehicle_type?: string | null;
  mototaxi_drivers?: { full_name?: string | null; phone?: string | null; municipality?: string | null } | null;
};

const ACTIVE_STATUSES = new Set([
  "pendente", "aguarda_proposta", "proposta_enviada",
  "aceite", "a_caminho", "chegou_passageiro", "em_viagem",
]);

const STATUS_LABELS: Record<string, string> = {
  pendente: "A aguardar motorista",
  aguarda_proposta: "A aguardar proposta de preço",
  proposta_enviada: "Proposta enviada",
  aceite: "Viagem aceite",
  a_caminho: "Motorista a caminho",
  chegou_passageiro: "Motorista chegou",
  em_viagem: "Em viagem",
  concluida: "Concluída",
  cancelada: "Cancelada",
  recusado: "Recusada",
  expirado: "Expirada",
};

function elapsedSince(value?: string | null, now = Date.now()) {
  if (!value) return "—";
  const start = new Date(value).getTime();
  if (!Number.isFinite(start)) return "—";
  const seconds = Math.max(0, Math.floor((now - start) / 1000));
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (days) return `${days}d ${hours}h ${minutes}min`;
  if (hours) return `${hours}h ${minutes}min`;
  if (minutes) return `${minutes}min ${secs}s`;
  return `${secs}s`;
}

function dateTime(value?: string | null) {
  if (!value) return "Não registado";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Não registado";
  return new Intl.DateTimeFormat("pt-AO", {
    timeZone: "Africa/Luanda", day: "2-digit", month: "2-digit",
    year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).format(date);
}

export function AdminLiveRideMonitor({
  rides,
  isFetching,
  durationAlerts = [],
}: {
  rides: Ride[];
  isFetching?: boolean;
  durationAlerts?: DurationAlert[];
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const activeRides = useMemo(
    () => rides.filter((ride) => ACTIVE_STATUSES.has(String(ride.status ?? "")))
      .sort((a, b) => new Date(a.created_at ?? 0).getTime() - new Date(b.created_at ?? 0).getTime()),
    [rides],
  );
  const waiting = activeRides.filter((ride) =>
    ["pendente", "aguarda_proposta", "proposta_enviada"].includes(String(ride.status)),
  ).length;
  const inProgress = activeRides.filter((ride) =>
    ["aceite", "a_caminho", "chegou_passageiro", "em_viagem"].includes(String(ride.status)),
  ).length;

  return (
    <section className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Timer className="h-5 w-5 text-primary" />
            <h2 className="font-display text-xl font-black">Monitorização de viagens abertas</h2>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Acompanhamento desde a criação do pedido. Os tempos decorrem em tempo real e a lista actualiza automaticamente.
          </p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full bg-muted px-3 py-1.5 text-xs font-semibold text-muted-foreground">
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          {isFetching ? "A actualizar…" : "Actualização automática"}
        </span>
      </div>

      {durationAlerts.length > 0 && (
        <section className="space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/5 p-4" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-amber-800 dark:text-amber-300">Alertas de duração de viagem</h3>
              <p className="text-xs text-muted-foreground">Gerados quando uma viagem em andamento ultrapassa o limite contado desde o início do trajecto.</p>
            </div>
            <span className="rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-800 dark:text-amber-300">{durationAlerts.length} alerta(s)</span>
          </div>
          <div className="space-y-2">
            {durationAlerts.map((alert) => {
              const ride = rides.find((item) => item.id === alert.ride_request_id);
              return (
                <article key={alert.id} className="rounded-lg border border-amber-500/25 bg-card p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{ride?.passenger_name || "Passageiro não identificado"}</p>
                      <p className="text-xs text-muted-foreground">{ride?.passenger_phone || "Telefone não registado"} · Viagem {alert.ride_request_id.slice(0, 8)}</p>
                    </div>
                    <span className="rounded-full bg-amber-500/15 px-2 py-1 text-xs font-bold text-amber-800 dark:text-amber-300">Limite: {alert.threshold_minutes} min</span>
                  </div>
                  <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                    <p><span className="text-muted-foreground">Tempo em viagem: </span><strong className="font-mono">{elapsedSince(alert.started_at, now)}</strong></p>
                    <p><span className="text-muted-foreground">Motorista: </span><strong>{ride?.mototaxi_drivers?.full_name || "Não identificado"}</strong></p>
                    <p><span className="text-muted-foreground">Partida: </span>{ride?.pickup_description || "Não registada"}</p>
                    <p><span className="text-muted-foreground">Destino: </span>{ride?.destination_description || "Não registado"}</p>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">Alerta registado em {dateTime(alert.created_at)}. Verificar a situação com os intervenientes; este alerta não confirma uma emergência.</p>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border p-4">
          <p className="text-sm text-muted-foreground">Viagens abertas</p>
          <p className="mt-1 text-3xl font-black tabular-nums">{activeRides.length}</p>
        </div>
        <div className="rounded-xl border border-border p-4">
          <p className="text-sm text-muted-foreground">À espera de resposta</p>
          <p className="mt-1 text-3xl font-black tabular-nums">{waiting}</p>
        </div>
        <div className="rounded-xl border border-border p-4">
          <p className="text-sm text-muted-foreground">Aceites / em execução</p>
          <p className="mt-1 text-3xl font-black tabular-nums">{inProgress}</p>
        </div>
      </div>

      {activeRides.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-8 text-center">
          <Bike className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-2 font-semibold">Não existem viagens abertas neste momento.</p>
          <p className="mt-1 text-sm text-muted-foreground">Os novos pedidos aparecerão aqui quando forem registados.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {activeRides.map((ride) => {
            const status = String(ride.status ?? "desconhecido");
            const waitingForDriver = ["pendente", "aguarda_proposta", "proposta_enviada"].includes(status);
            return (
              <article key={ride.id} className="rounded-xl border border-border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold">{ride.passenger_name || "Passageiro não identificado"}</span>
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${waitingForDriver ? "bg-amber-500/10 text-amber-700 dark:text-amber-300" : "bg-primary/10 text-primary"}`}>
                        {STATUS_LABELS[status] ?? status}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {ride.passenger_phone || "Telefone não registado"} · {ride.vehicle_type === "carro" ? "Táxi" : "Mototáxi"}
                    </p>
                  </div>
                  <div className="rounded-lg bg-primary/10 px-3 py-2 text-right">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Tempo aberto</p>
                    <p className="font-mono text-lg font-black tabular-nums">{elapsedSince(ride.created_at, now)}</p>
                  </div>
                </div>

                <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <p className="text-muted-foreground">Pedido criado</p>
                    <p className="font-medium">{dateTime(ride.created_at)}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Motorista</p>
                    <p className="font-medium">{ride.mototaxi_drivers?.full_name || "Ainda não associado / não disponível"}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Partida</p>
                    <p className="font-medium">{ride.pickup_description || "Não registada"}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Destino</p>
                    <p className="font-medium">{ride.destination_description || "Não registado"}</p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 border-t border-border pt-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5" />Desde o pedido: <strong className="font-mono text-foreground">{elapsedSince(ride.created_at, now)}</strong></span>
                  {ride.accepted_at && <span>Aceite: {dateTime(ride.accepted_at)}</span>}
                  {ride.started_at && <span>Iniciada: {dateTime(ride.started_at)}</span>}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
