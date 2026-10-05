import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useSession } from "@/hooks/use-session";
import { lazy, Suspense, useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Bike, CheckCircle2, Loader2, MapPin, Phone, Star, XCircle } from "lucide-react";
import { toast } from "sonner";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import {
  cancelRideRequest,
  createRideRequest,
  getRideStatus,
  listNearbyDrivers,
  getMyPassengerProfile,
} from "@/lib/mototaxi.functions";

const MototaxiMap = lazy(() => import("@/components/mototaxi-map"));

export const Route = createFileRoute("/mototaxi")({
  head: () => ({
    meta: [
      { title: "Mototáxi — Bazar do Bié" },
      { name: "description", content: "Encontra motoqueiros disponíveis perto de ti no Cuito e peça uma viagem." },
      { property: "og:title", content: "Mototáxi — Bazar do Bié" },
      { property: "og:description", content: "Motoqueiros disponíveis perto de ti, no município do Cuito." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MototaxiPassengerPage,
});

type NearbyDriver = {
  id: string;
  fullName: string;
  photoUrl: string | null;
  vehiclePhotoUrl: string | null;
  rating: number;
  tripsCount: number;
  vehicle: { make: string; model: string; color: string; plate: string };
  municipality: string;
  distanceKm: number;
};

type RideRef = { requestId: string; token: string };
type Phase = "locate" | "choose" | "form" | "waiting" | "accepted" | "failed";

const RIDE_KEY = "mototaxi-ride-v1";
const MAPS_KEY = import.meta.env["VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY"] as string | undefined;

function vehicleText(v: NearbyDriver["vehicle"]) {
  const parts = [v.make, v.model, v.color, v.plate].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Moto sem identificação indicada";
}

function MototaxiPassengerPage() {
  const runListNearby = useServerFn(listNearbyDrivers);
  const runCreate = useServerFn(createRideRequest);
  const runStatus = useServerFn(getRideStatus);
  const runCancel = useServerFn(cancelRideRequest);
  const runPassengerProfile = useServerFn(getMyPassengerProfile);
  const { user } = useSession();

  const [phase, setPhase] = useState<Phase>("locate");
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [locationAttempt, setLocationAttempt] = useState(0);
  const [selected, setSelected] = useState<NearbyDriver | null>(null);
  const [ride, setRide] = useState<RideRef | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pickup, setPickup] = useState("");
  const [destination, setDestination] = useState("");
  const [sending, setSending] = useState(false);

  const passengerProfile = useQuery({
    queryKey: ["mototaxi-passenger-profile", user?.id],
    enabled: !!user,
    queryFn: async () => runPassengerProfile(),
  });

  // Retoma um pedido em aberto ao recarregar a página.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(RIDE_KEY);
      if (saved) setRide(JSON.parse(saved) as RideRef);
    } catch {
      /* ignora */
    }
  }, []);

  const nearby = useQuery({
    queryKey: ["mototaxi-nearby", position?.lat, position?.lng],
    enabled: !!position,
    refetchInterval: 20000,
    queryFn: async () => runListNearby({ data: { lat: position!.lat, lng: position!.lng } }),
  });

  const rideStatus = useQuery({
    queryKey: ["mototaxi-ride", ride?.requestId],
    enabled: !!ride,
    refetchInterval: 4000,
    queryFn: async () => runStatus({ data: { requestId: ride!.requestId, token: ride!.token } }),
  });

  useEffect(() => {
    const status = rideStatus.data?.status;
    if (!status) return;
    if (status === "aceite") {
      setPhase("accepted");
      localStorage.removeItem(RIDE_KEY);
    } else if (status === "recusado" || status === "expirado" || status === "cancelado") {
      localStorage.removeItem(RIDE_KEY);
      setPhase("choose");
      if (status === "recusado") toast.info("O motoqueiro não pôde aceitar. Escolhe outro, por favor.");
      if (status === "expirado") toast.info("O pedido expirou. Escolhe um motoqueiro de novo.");
    }
  }, [rideStatus.data?.status]);

  function requestLocation() {
    if (!("geolocation" in navigator)) {
      setGeoError("O teu navegador não suporta localização. Usa Chrome/Firefox/Safari num telemóvel com localização ativa.");
      return;
    }

    setLocating(true);
    setGeoError(null);
    setLocationAttempt((n) => n + 1);

    const success = (pos: GeolocationPosition) => {
      setPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      setLocating(false);
      setPhase((p) => (p === "locate" ? "choose" : p));
    };

    const fail = (err: GeolocationPositionError) => {
      if (err.code === err.PERMISSION_DENIED) {
        setLocating(false);
        setGeoError("O acesso à localização foi bloqueado. Permite a localização para este site nas definições do navegador/telemóvel e toca novamente em “Permitir localização”.");
        return;
      }
      // Primeiro tenta GPS de alta precisão; se falhar, tenta a localização de rede/Wi‑Fi.
      navigator.geolocation.getCurrentPosition(
        success,
        () => {
          setLocating(false);
          setGeoError("Não foi possível obter a localização. Ativa a localização/GPS do telemóvel, verifica a ligação à internet e tenta novamente.");
        },
        { enableHighAccuracy: false, timeout: 20000, maximumAge: 60000 },
      );
    };

    navigator.geolocation.getCurrentPosition(
      success,
      fail,
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }

  async function submitRide(e: FormEvent) {
    e.preventDefault();
    if (!selected || !position) return;
    setSending(true);
    try {
      const result = await runCreate({
        data: {
          driverId: selected.id,
          passengerName: passengerProfile.data?.full_name ?? "",
          passengerPhone: passengerProfile.data?.phone ?? "",
          pickupLat: position.lat,
          pickupLng: position.lng,
          pickupDescription: pickup.trim(),
          destinationDescription: destination.trim(),
        },
      });
      const ref = { requestId: result.requestId, token: result.token };
      localStorage.setItem(RIDE_KEY, JSON.stringify(ref));
      setRide(ref);
      setPhase("waiting");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível pedir a viagem.");
    } finally {
      setSending(false);
    }
  }

  async function cancelRide() {
    if (!ride) return;
    try {
      await runCancel({ data: { requestId: ride.requestId, token: ride.token } });
      localStorage.removeItem(RIDE_KEY);
      setRide(null);
      setPhase("choose");
      toast.info("Pedido cancelado.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível cancelar.");
    }
  }

  const drivers = nearby.data?.drivers ?? [];
  const serviceArea = nearby.data?.serviceArea;
  const acceptedDriver = rideStatus.data?.driver ?? null;

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-5">
        <div className="flex items-center gap-2">
          <Bike className="h-6 w-6 text-primary" />
          <h1 className="font-display text-2xl font-black">Mototáxi</h1>
          <span className="ml-auto rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
            Município do Cuito
          </span>
          {user && <Link to="/mototaxi-passageiro" className="text-xs font-bold text-primary">Minha área</Link>}
        </div>
        <p className="text-sm text-muted-foreground">
          Permite a localização onde quer que estejas. O sistema verifica automaticamente se estás dentro da área de atendimento do Cuito.
        </p>

        {!user && (
          <div className="space-y-3 rounded-2xl border border-primary/20 bg-primary/5 p-4">
            <h2 className="font-display text-lg font-black">Cadastro necessário</h2>
            <p className="text-sm text-muted-foreground">Para solicitar um mototáxi, primeiro cria o teu perfil com BI e fotografia tipo passe. Isso ajuda a manter as viagens identificadas.</p>
            <Link to="/mototaxi-cadastro" className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground">
              Criar cadastro de passageiro
            </Link>
            <Link to="/auth" className="block text-center text-sm font-bold text-primary">Já tenho conta — Entrar</Link>
          </div>
        )}

        {user && passengerProfile.data === null && !passengerProfile.isLoading && (
          <div className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
            <h2 className="font-display text-lg font-black">Conclui o teu cadastro</h2>
            <p className="text-sm">Antes de solicitar uma viagem, precisamos do teu BI e da fotografia tipo passe.</p>
            <Link to="/mototaxi-cadastro" className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground">
              Completar cadastro
            </Link>
          </div>
        )}

        {user && passengerProfile.data && phase === "locate" && (
          <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
            <p className="flex items-center gap-2 font-bold"><MapPin className="h-4 w-4 text-primary" /> Onde estás?</p>
            <p className="text-sm text-muted-foreground">
              Precisamos da tua localização para mostrar os motoqueiros disponíveis perto de ti.
            </p>
            <button
              onClick={requestLocation}
              disabled={locating}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50"
            >
              {locating ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
              {locating ? "A procurar a tua localização…" : "Permitir localização"}
            </button>
            {geoError && <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">{geoError}</p>}
            <p className="text-xs text-muted-foreground">A localização só é usada para encontrar motoqueiros próximos. Não precisas de estar no Cuito para permitir o acesso à localização.</p>
          </div>
        )}

        {user && passengerProfile.data && position && ["choose", "form", "waiting", "accepted", "failed"].includes(phase) && (
          <>
            {MAPS_KEY && (
              <Suspense fallback={<div className="h-72 w-full rounded-2xl border border-border bg-card sm:h-80" />}>
                <MototaxiMap
                  apiKey={MAPS_KEY}
                  center={position}
                  passenger={position}
                  drivers={drivers.map((d) => ({ id: d.id, lat: d.lat, lng: d.lng, fullName: d.fullName }))}
                  selectedDriverId={selected?.id ?? null}
                  onSelectDriver={(id) => {
                    const d = drivers.find((x) => x.id === id);
                    if (d) setSelected(d);
                  }}
                />
              </Suspense>
            )}
            {phase === "choose" && (
              <div className="space-y-3">
                {serviceArea && !serviceArea.inside && (
                  <div className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                    <div>
                      <p className="font-bold">Estás fora da área de atendimento</p>
                      <p className="mt-1 text-sm text-muted-foreground">A tua localização foi obtida corretamente, mas o Mototáxi Bazar do Bié está disponível apenas no município do Cuito, num raio de {serviceArea.radiusKm} km.</p>
                      <p className="mt-1 text-xs text-muted-foreground">Distância aproximada ao centro do Cuito: {serviceArea.distanceFromCenterKm} km.</p>
                    </div>
                  </div>
                )}
                {serviceArea?.inside && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span>Estás dentro da área de atendimento do Cuito.</span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-black">Motoqueiros disponíveis</h2>
                  <button onClick={requestLocation} className="text-xs font-semibold text-primary">
                    Atualizar localização
                  </button>
                </div>
                {nearby.isLoading && <p className="text-sm text-muted-foreground">A procurar motoqueiros…</p>}
                {!nearby.isLoading && serviceArea?.inside && drivers.length === 0 && (
                  <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
                    Ainda não há motoqueiros disponíveis perto de ti. Volta a tentar dentro de alguns minutos.
                  </p>
                )}
                <div className="grid gap-3">
                  {drivers.map((d) => (
                    <button
                      key={d.id}
                      onClick={() => setSelected(d)}
                      className={`rounded-2xl border p-3 text-left transition ${
                        selected?.id === d.id ? "border-primary bg-primary/10" : "border-border bg-card"
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary font-display text-lg font-black">
                          {d.photoUrl ? (
                            <img src={d.photoUrl} alt={d.fullName} className="h-full w-full object-cover" />
                          ) : (
                            d.fullName.slice(0, 1).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-bold">{d.fullName}</p>
                          <p className="text-xs text-muted-foreground">{vehicleText(d.vehicle)}</p>
                        </div>
                        <div className="text-right text-xs">
                          <p className="flex items-center justify-end gap-1 font-bold">
                            <Star className="h-3.5 w-3.5 text-primary" /> {d.rating > 0 ? d.rating.toFixed(1) : "Novo"}
                          </p>
                          <p className="text-muted-foreground">{d.tripsCount} viagens</p>
                        </div>
                      </div>
                      {d.vehiclePhotoUrl && <img src={d.vehiclePhotoUrl} alt={"Motorizada de " + d.fullName} className="mt-3 h-24 w-full rounded-xl object-cover" />}
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-bold text-emerald-500">Disponível</span>
                        <span className="rounded-full border border-border px-2 py-0.5">≈ {d.distanceKm} km</span>
                      </div>
                    </button>
                  ))}
                </div>
                {selected && (
                  <button
                    onClick={() => setPhase("form")}
                    className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground"
                  >
                    Solicitar {selected.fullName}
                  </button>
                )}
              </div>
            )}

            {phase === "form" && selected && position && (
              <form onSubmit={submitRide} className="space-y-3 rounded-2xl border border-primary/30 bg-card p-4">
                <p className="font-display text-lg font-black">Pedido para {selected.fullName}</p>
                <div className="rounded-xl bg-secondary/60 p-3 text-sm">
                  <p className="font-bold">{passengerProfile.data?.full_name}</p>
                  <p className="text-muted-foreground">{passengerProfile.data?.phone} · BI {passengerProfile.data?.bi_status === "verificado" ? "verificado" : "em verificação"}</p>
                </div>
                <label className="block space-y-1 text-sm font-semibold">
                  Ponto de encontro (opcional)
                  <input maxLength={240} value={pickup} onChange={(e) => setPickup(e.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" placeholder="Ex.: perto do mercado municipal" />
                </label>
                <label className="block space-y-1 text-sm font-semibold">
                  Para onde vais? (opcional)
                  <input maxLength={240} value={destination} onChange={(e) => setDestination(e.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" placeholder="Ex.: bairro Kalusinga" />
                </label>
                <button disabled={sending} className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">
                  {sending ? "A enviar pedido…" : "Enviar pedido de viagem"}
                </button>
                <button type="button" onClick={() => setPhase("choose")} className="w-full text-xs font-semibold text-muted-foreground">
                  Escolher outro motoqueiro
                </button>
              </form>
            )}

            {phase === "waiting" && (
              <div className="space-y-3 rounded-2xl border border-border bg-card p-4 text-center">
                <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />
                <p className="font-bold">A aguardar a resposta do motoqueiro…</p>
                <p className="text-sm text-muted-foreground">Se ele não responder a tempo, o pedido expira automaticamente.</p>
                <button onClick={cancelRide} className="w-full rounded-xl border border-border px-4 py-2.5 text-sm font-semibold">
                  Cancelar pedido
                </button>
              </div>
            )}

            {phase === "accepted" && acceptedDriver && (
              <div className="space-y-3 rounded-2xl border border-primary/40 bg-primary/10 p-4">
                <p className="flex items-center gap-2 font-display text-lg font-black"><CheckCircle2 className="h-5 w-5 text-primary" /> Motoqueiro a caminho!</p>
                <div className="rounded-xl bg-background p-3">
                  <p className="font-bold">{acceptedDriver.fullName}</p>
                  <p className="text-sm text-muted-foreground">{vehicleText(acceptedDriver.vehicle)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    ⭐ {acceptedDriver.rating > 0 ? acceptedDriver.rating.toFixed(1) : "Novo"} · {acceptedDriver.tripsCount} viagens
                  </p>
                </div>
                {acceptedDriver.phone && (
                  <a href={`tel:${acceptedDriver.phone}`} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground">
                    <Phone className="h-4 w-4" /> Ligar ao motoqueiro
                  </a>
                )}
                <button
                  onClick={() => {
                    setRide(null);
                    setPhase("choose");
                  }}
                  className="w-full text-xs font-semibold text-muted-foreground"
                >
                  Terminar — voltar à lista de motoqueiros
                </button>
              </div>
            )}

            {phase === "failed" && (
              <div className="space-y-2 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
                <p className="flex items-center gap-2 font-bold"><XCircle className="h-4 w-4" /> O pedido não foi aceite.</p>
                <button onClick={() => setPhase("choose")} className="w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground">
                  Escolher outro motoqueiro
                </button>
              </div>
            )}
          </>
        )}

        <Link to="/mototaxi-motorista" className="block rounded-2xl border border-border bg-card p-3 text-sm font-semibold">
          És motoqueiro? Abre o teu painel Mototáxi →
        </Link>
      </main>
      <SiteFooter />
    </div>
  );
}
