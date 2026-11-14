import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, Bike, Loader2, MapPin, ShieldCheck, UserRound } from "lucide-react";
import { toast } from "sonner";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { createDriverInitiatedRideRequest } from "@/lib/mototaxi.functions";

export const Route = createFileRoute("/_authenticated/mototaxi-motorista/nova-viagem")({
  head: () => ({ meta: [{ title: "Nova viagem — Bazar do Bié Transportes" }] }),
  component: DriverNewRidePage,
});

type ScanContext = { passengerCardToken: string; passengerName: string; scannedAt: string };

function DriverNewRidePage() {
  const createRequest = useServerFn(createDriverInitiatedRideRequest);
  const [scan, setScan] = useState<ScanContext | null>(null);
  const [destination, setDestination] = useState("");
  const [sending, setSending] = useState(false);
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsError, setGpsError] = useState("");
  const [gpsLoading, setGpsLoading] = useState(true);
  const [created, setCreated] = useState<{ fareKz: number; distanceMeters?: number | undefined; passengerName: string } | null>(null);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("bazar-seguro-trip-context-v1");
      if (!raw) return;
      const parsed = JSON.parse(raw) as ScanContext;
      if (/^[a-f0-9]{64}$/.test(parsed.passengerCardToken) && typeof parsed.passengerName === "string") setScan(parsed);
    } catch { /* contexto inválido: mantém a página em estado de erro */ }
  }, []);

  function refreshGps() {
    if (!navigator.geolocation) {
      setGpsError("Este dispositivo não disponibiliza localização GPS.");
      setGpsLoading(false);
      return;
    }
    setGpsLoading(true);
    setGpsError("");
    navigator.geolocation.getCurrentPosition(
      position => {
        setGps({ lat: position.coords.latitude, lng: position.coords.longitude });
        setGpsError("");
        setGpsLoading(false);
      },
      error => {
        setGps(null);
        setGpsError(error.code === error.PERMISSION_DENIED
          ? "Autoriza a localização do telemóvel para registar o ponto de partida."
          : "Não foi possível obter a localização. Activa o GPS e tenta novamente.");
        setGpsLoading(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  }

  useEffect(() => { refreshGps(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!scan) {
      toast.error("Volta ao leitor Bazar Seguro e lê novamente o cartão do passageiro.");
      return;
    }
    if (!gps) {
      toast.error("É necessária a localização GPS actual para criar a viagem.");
      refreshGps();
      return;
    }
    if (destination.trim().length < 2) {
      toast.error("Indica o destino da viagem.");
      return;
    }
    setSending(true);
    try {
      const result = await createRequest({ data: {
        passengerCardToken: scan.passengerCardToken,
        destinationDescription: destination.trim(),
        pickupLat: gps.lat,
        pickupLng: gps.lng,
      } });
      setCreated(result);
      sessionStorage.removeItem("bazar-seguro-trip-context-v1");
      toast.success("Pedido enviado ao passageiro para confirmação.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível criar o pedido.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader showSearch={false} />
      <main className="mx-auto max-w-xl space-y-5 px-4 py-8">
        <Link to="/mototaxi-motorista" className="inline-flex items-center gap-2 text-sm font-semibold text-primary"><ArrowLeft className="h-4 w-4" /> Voltar ao painel do motorista</Link>
        <header className="space-y-2">
          <div className="flex items-center gap-2 text-primary"><Bike className="h-6 w-6" /><span className="text-xs font-black uppercase tracking-wider">Bazar do Bié Transportes</span></div>
          <h1 className="font-display text-2xl font-black">Nova viagem</h1>
          <p className="text-sm text-muted-foreground">O cartão já identificou o passageiro. Só precisas de indicar o destino.</p>
        </header>

        {!scan ? (
          <section className="space-y-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-5">
            <p className="font-bold">Não foi encontrado um cartão de passageiro nesta sessão.</p>
            <p className="text-sm text-muted-foreground">Abre o Bazar Seguro, inicia a leitura e aponta a câmara ao QR do passageiro.</p>
            <Link to="/bazar-seguro" className="inline-flex min-h-11 items-center rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">Abrir leitor Bazar Seguro</Link>
          </section>
        ) : created ? (
          <section className="space-y-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-5">
            <ShieldCheck className="h-10 w-10 text-emerald-600" />
            <h2 className="text-xl font-black">Pedido enviado</h2>
            <p className="text-sm">O pedido para <b>{created.passengerName}</b> foi registado. A viagem só será confirmada quando o passageiro aceitar.</p>
            <div className="rounded-xl bg-background p-4 text-sm">
              <p><b>Destino:</b> {destination}</p>
              {created.distanceMeters != null && <p><b>Distância estimada:</b> {(created.distanceMeters / 1000).toLocaleString("pt-AO", { maximumFractionDigits: 1 })} km</p>}
              <p className="text-lg font-black">{created.fareKz.toLocaleString("pt-AO")} Kz</p>
              <p className="text-xs text-muted-foreground">Preço calculado automaticamente pelo percurso estimado.</p>
            </div>
            <Link to="/mototaxi-motorista" className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground">Voltar ao painel</Link>
          </section>
        ) : (
          <form onSubmit={submit} className="space-y-4 rounded-2xl border border-border bg-card p-5">
            <div className="flex items-center gap-3 rounded-xl bg-secondary/60 p-3">
              <span className="grid h-11 w-11 place-items-center rounded-full bg-background"><UserRound className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1"><p className="text-xs text-muted-foreground">Passageiro identificado pelo cartão</p><p className="truncate font-bold">{scan.passengerName}</p></div>
              <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600" />
            </div>
            <label className="block space-y-2 text-sm font-bold">
              <span className="flex items-center gap-2"><MapPin className="h-4 w-4 text-primary" /> Destino da viagem</span>
              <input value={destination} onChange={event => setDestination(event.target.value)} required minLength={2} maxLength={240} placeholder="Ex.: Hospital, mercado, bairro…" className="h-12 w-full rounded-xl border border-border bg-background px-3 font-normal outline-none focus:ring-2 focus:ring-primary" />
            </label>
            <div className="rounded-xl border border-border bg-secondary/40 p-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <div><p className="font-bold">Ponto de partida</p><p className="text-xs text-muted-foreground">{gpsLoading ? "A obter localização GPS…" : gps ? "Localização obtida automaticamente" : gpsError}</p></div>
                <button type="button" onClick={refreshGps} disabled={gpsLoading} className="rounded-lg border border-border px-3 py-2 text-xs font-bold disabled:opacity-50">{gpsLoading ? "A localizar…" : "Actualizar GPS"}</button>
              </div>
              {gps && <p className="mt-2 text-xs text-muted-foreground">GPS: {gps.lat.toFixed(5)}, {gps.lng.toFixed(5)}</p>}
            </div>
            <p className="text-xs text-muted-foreground">Só precisas de indicar o destino. A origem vem do GPS do telemóvel e o sistema calcula a distância e o preço automaticamente quando encontra o destino no mapa.</p>
            <button disabled={sending || gpsLoading || !gps || destination.trim().length < 2} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-black text-primary-foreground disabled:opacity-50">
              {sending ? <><Loader2 className="h-4 w-4 animate-spin" /> A enviar pedido…</> : "Enviar pedido ao passageiro"}
            </button>
          </form>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
