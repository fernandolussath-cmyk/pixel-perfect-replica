import { createFileRoute, Link } from "@tanstack/react-router";
import { seoHead } from "@/lib/seo";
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
  quoteMototaxiRide,
  searchMototaxiPlaces,
  submitMototaxiReview,
} from "@/lib/mototaxi.functions";

const MototaxiMap = lazy(() => import("@/components/mototaxi-map"));

export const Route = createFileRoute("/mototaxi")({
  head: () => seoHead({ path: "/mototaxi", title: "Mototáxi no Cuito e Cunhinga — Bazar do Bié", description: "Encontra motoqueiros aprovados e disponíveis no Cuito e em Cunhinga, Bié, e pede uma viagem." }),

  component: MototaxiPassengerPage,
});

type NearbyDriver = {
  id: string;
  fullName: string;
  photoUrl: string | null;
  vehiclePhotoUrl: string | null;
  rating: number;
  tripsCount: number;
  acceptedPaymentMethods: string[];
  vehicle: { make: string; model: string; color: string; plate: string };
  municipality: string;
  distanceKm: number;
};

type RideRef = { requestId: string; token: string };
type RideQuote = { destinationLat: number | null; destinationLng: number | null; resolvedDestination: string; distanceMeters: number; distanceKm: number; fareKz: number; distanceSource: string; rateText: string };
type DestinationSuggestion = { label: string; lat: number; lng: number; category?: string };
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
  const runQuote = useServerFn(quoteMototaxiRide);
  const runSearchPlaces = useServerFn(searchMototaxiPlaces);
  const runReview = useServerFn(submitMototaxiReview);
  const { user } = useSession();

  const [phase, setPhase] = useState<Phase>("locate");
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(null);
  const [locationAccuracy, setLocationAccuracy] = useState<number | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [manualLocationOpen, setManualLocationOpen] = useState(false);
  const [manualLocation, setManualLocation] = useState("Cuito");
  const [manualPickupArea, setManualPickupArea] = useState("");
  const [manualDistanceKm, setManualDistanceKm] = useState("");
  const [manualDestinationDistance, setManualDestinationDistance] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [selected, setSelected] = useState<NearbyDriver | null>(null);
  const [ride, setRide] = useState<RideRef | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pickup, setPickup] = useState("");
  const [destination, setDestination] = useState("");
  const [destinationSuggestions, setDestinationSuggestions] = useState<DestinationSuggestion[]>([]);
  const [selectedDestination, setSelectedDestination] = useState<DestinationSuggestion | null>(null);
  const [searchingDestinations, setSearchingDestinations] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState("Dinheiro");
  const [sending, setSending] = useState(false);
  const [quote, setQuote] = useState<RideQuote | null>(null);
  const [quoteFor, setQuoteFor] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSending, setReviewSending] = useState(false);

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

  // Recebe a seleção feita na Área do Passageiro sem perder a localização/motoqueiro na navegação.
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("mototaxi-pending-selection-v1");
      if (!raw) return;
      const pending = JSON.parse(raw) as { position?: { lat: number; lng: number }; driverId?: string };
      if (pending.position && Number.isFinite(pending.position.lat) && Number.isFinite(pending.position.lng)) {
        setPosition(pending.position);
        setPhase("choose");
      }
      if (pending.driverId) sessionStorage.setItem("mototaxi-pending-driver-v1", pending.driverId);
      sessionStorage.removeItem("mototaxi-pending-selection-v1");
    } catch {
      sessionStorage.removeItem("mototaxi-pending-selection-v1");
    }
  }, []);

  // Quando a lista de motoqueiros carregar, restaura o escolhido e abre o formulário do pedido.
  useEffect(() => {
    if (!drivers.length) return;
    const pendingDriverId = sessionStorage.getItem("mototaxi-pending-driver-v1");
    if (!pendingDriverId) return;
    const driver = drivers.find((item) => item.id === pendingDriverId);
    if (driver) {
      setSelected(driver);
      setPhase("form");
    } else {
      toast.info("O motoqueiro escolhido já não está disponível. Escolhe outro, por favor.");
    }
    sessionStorage.removeItem("mototaxi-pending-driver-v1");
  }, [drivers]);

  const destinationMunicipality = position
    ? (Math.hypot((position.lat + 12.3833) * 111, (position.lng - 16.9333) * 111 * Math.cos(position.lat * Math.PI / 180)) <= Math.hypot((position.lat + 12.23386) * 111, (position.lng - 16.78177) * 111 * Math.cos(position.lat * Math.PI / 180)) ? "Cuito" : "Cunhinga")
    : "Cuito";

  // Sugestões dos dois municípios: a origem não limita o destino.
  // Locais fixos limitados a referências e bairros já usados pelo projecto.
  // Hospitais, escolas, administrações, jardins e paragens são procurados no mapa em tempo real,
  // para não apresentar nomes de estabelecimentos sem coordenadas confirmadas.
  const localPlaceSuggestions = [
    "Cuito, centro", "Bairro Catraio, Cuito", "Bairro Chitumba, Cuito", "Bairro Mayaya, Cuito",
    "Bairro Embala, Cuito", "Centralidade do Cuito", "Hospital Sanatório do Cuito",
    "Avenida Joaquim Capango, Cuito", "Estação Ferroviária do Cuito",
    "Cunhinga, centro", "Bairro 4 de Abril, Cunhinga", "Samumba, Cunhinga",
    "Comando Municipal da Polícia, Cunhinga", "Belo Horizonte, Cunhinga", "Estação Ferroviária de Cunhinga",
  ];

  useEffect(() => {
    if (phase !== "form" || destination.trim().length < 2) {
      setDestinationSuggestions([]);
      setSearchingDestinations(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearchingDestinations(true);
      try {
        const result = await runSearchPlaces({ data: { query: destination.trim(), municipality: destinationMunicipality } });
        if (!cancelled) {
          const live = (result.places ?? []) as DestinationSuggestion[];
          const local = localPlaceSuggestions
            .filter((label) => label.toLocaleLowerCase("pt-AO").includes(destination.trim().toLocaleLowerCase("pt-AO")))
            .map((label) => ({ label, lat: 0, lng: 0, category: "Bairro ou referência local" }));
          const combined = [...live, ...local].filter((place, index, all) => all.findIndex((other) => other.label.toLowerCase() === place.label.toLowerCase()) === index).slice(0, 7);
          setDestinationSuggestions(combined);
        }
      } catch {
        if (!cancelled) setDestinationSuggestions(localPlaceSuggestions
          .filter((label) => label.toLocaleLowerCase("pt-AO").includes(destination.trim().toLocaleLowerCase("pt-AO")))
          .map((label) => ({ label, lat: 0, lng: 0, category: "Bairro ou referência local" })));
      } finally {
        if (!cancelled) setSearchingDestinations(false);
      }
    }, 850);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [destination, destinationMunicipality, phase, runSearchPlaces]);

  useEffect(() => {
    if (phase !== "form" || !position || destination.trim().length < 2) {
      setQuote(null);
      setQuoteFor("");
      setQuoteError(null);
      setQuoting(false);
      return;
    }
    let cancelled = false;
    setQuote(null);
    setQuoteFor("");
    setQuoteError(null);
    setQuoting(true);
    const timer = window.setTimeout(async () => {
      try {
        const selectedPlace = selectedDestination && selectedDestination.label === destination.trim() && selectedDestination.lat !== 0 && selectedDestination.lng !== 0 ? selectedDestination : null;
        const result = await runQuote({ data: { pickupLat: position.lat, pickupLng: position.lng, destinationDescription: destination.trim(), municipality: destinationMunicipality, ...(selectedPlace ? { destinationLat: selectedPlace.lat, destinationLng: selectedPlace.lng, resolvedDestination: selectedPlace.label } : {}) } });
        if (!cancelled) {
          const computed = result as RideQuote;
          const manualKm = (manualMode || manualDestinationDistance) ? Number(manualDistanceKm) : 0;
          if ((manualMode || manualDestinationDistance) && Number.isFinite(manualKm) && manualKm > 0) {
            const meters = Math.round(manualKm * 1000);
            setQuote({ ...computed, distanceMeters: meters, distanceKm: Math.round(meters / 100) / 10, fareKz: Math.max(100, Math.ceil(meters / 200) * 100), distanceSource: "distância aproximada indicada pelo passageiro" });
          } else {
            setQuote(computed);
          }
          setQuoteFor(destination.trim());
        }
      } catch (err) {
        const manualKm = (manualMode || manualDestinationDistance) ? Number(manualDistanceKm) : 0;
        if (!cancelled && (manualMode || manualDestinationDistance) && Number.isFinite(manualKm) && manualKm > 0) {
          const meters = Math.round(manualKm * 1000);
          setQuote({ destinationLat: null, destinationLng: null, resolvedDestination: destination.trim() + " (localização não encontrada no mapa)", distanceMeters: meters, distanceKm: Math.round(meters / 100) / 10, fareKz: Math.max(100, Math.ceil(meters / 200) * 100), distanceSource: "distância aproximada indicada pelo passageiro", rateText: "100 Kz por cada 200 metros iniciados" });
          setQuoteFor(destination.trim());
          setQuoteError(null);
        } else if (!cancelled) setQuoteError(err instanceof Error ? err.message : "Não foi possível calcular a viagem.");
      } finally {
        if (!cancelled) setQuoting(false);
      }
    }, 650);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [destination, destinationMunicipality, position, phase, runQuote, selectedDestination, manualMode, manualDestinationDistance, manualDistanceKm]);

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
    if (["aceite", "a_caminho", "chegou_passageiro", "em_viagem", "concluida"].includes(status)) {
      setPhase("accepted");
    } else if (status === "recusado" || status === "expirado" || status === "cancelado") {
      localStorage.removeItem(RIDE_KEY);
      setPhase("choose");
      if (status === "recusado") toast.info("O motoqueiro não pôde aceitar. Escolhe outro, por favor.");
      if (status === "expirado") toast.info("O pedido expirou. Escolhe um motoqueiro de novo.");
    }
  }, [rideStatus.data?.status]);

  async function requestLocation() {
    setLocating(true);
    setGeoError(null);

    if (!window.isSecureContext || !("geolocation" in navigator)) {
      setLocating(false);
      setGeoError("O GPS precisa de uma ligação segura (HTTPS) e de um navegador compatível. Abre o Bazar do Bié no Chrome e ativa a localização.");
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setLocationAccuracy(pos.coords.accuracy);
        setLocating(false);
        setPhase((p) => (p === "locate" ? "choose" : p));
        if (pos.coords.accuracy > 100) {
          setGeoError("A localização foi obtida, mas a precisão atual é de cerca de " + Math.round(pos.coords.accuracy) + " metros. Ativa a localização precisa/GPS e tenta novamente num local aberto.");
        }
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setLocating(false);
          setGeoError("A permissão de localização foi recusada. Nas definições do telemóvel, permite a localização para o navegador e ativa a localização precisa.");
          return;
        }
        // Segunda tentativa com localização do dispositivo menos exigente: evita falhas
        // em telemóveis que demoram a obter um sinal GPS forte.
        navigator.geolocation.getCurrentPosition(
          (fallback) => {
            setPosition({ lat: fallback.coords.latitude, lng: fallback.coords.longitude });
            setLocationAccuracy(fallback.coords.accuracy);
            setLocating(false);
            setPhase((current) => (current === "locate" ? "choose" : current));
            setGeoError("Usámos a melhor localização disponível do dispositivo. Precisão estimada: ±" + Math.round(fallback.coords.accuracy) + " m. Podes tocar em Atualizar GPS para tentar melhorar.");
          },
          () => {
            setLocating(false);
            setGeoError(err.code === err.TIMEOUT
              ? "O GPS demorou demasiado a responder. Ativa a localização do telemóvel e tenta novamente num local aberto."
              : "Não foi possível determinar a posição. Confirma a permissão e a localização do telemóvel.");
          },
          { enableHighAccuracy: false, timeout: 7000, maximumAge: 60000 },
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  }

  async function submitRide(e: FormEvent) {
    e.preventDefault();
    if (!selected || !position) return;
    if (!destination.trim() || !quote || quoteFor !== destination.trim()) {
      toast.error("Indica um destino válido e aguarda o cálculo automático da distância e do preço.");
      return;
    }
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
          ...(quote.destinationLat != null && quote.destinationLng != null ? { destinationLat: quote.destinationLat, destinationLng: quote.destinationLng } : {}),
          paymentMethod: selected.acceptedPaymentMethods.includes(paymentMethod) ? paymentMethod : (selected.acceptedPaymentMethods[0] ?? "Dinheiro"),
          ...((manualMode || manualDestinationDistance) && Number(manualDistanceKm) > 0 ? { approximateDistanceKm: Number(manualDistanceKm) } : {}),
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

  async function submitReview() {
    if (!ride || !rideStatus.data || rideStatus.data.status !== "concluida") return;
    setReviewSending(true);
    try {
      await runReview({ data: { requestId: ride.requestId, token: ride.token, rating: reviewRating, comment: reviewComment.trim() } });
      await rideStatus.refetch();
      toast.success("Obrigado! A tua avaliação foi guardada e vai ajudar outros passageiros.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível guardar a avaliação.");
    } finally {
      setReviewSending(false);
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
            Cuito e Cunhinga
          </span>
          {user && <Link to="/mototaxi-passageiro" className="text-xs font-bold text-primary">Minha área</Link>}
        </div>
        <p className="text-sm text-muted-foreground">
          Permite a localização onde quer que estejas. O sistema verifica automaticamente se estás dentro da área de atendimento do Cuito ou de Cunhinga.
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
            <button type="button" onClick={() => setManualLocationOpen((open) => !open)} className="w-full rounded-xl border border-border px-4 py-3 text-sm font-bold">{manualLocationOpen ? "Fechar localização manual" : "Não consigo localizar-me no mapa"}</button>
            {manualLocationOpen && <div className="space-y-3 rounded-xl border border-border p-3">
              <p className="text-sm font-semibold">Indica a zona aproximada onde estás</p>
              <label className="block space-y-1 text-sm font-semibold">Município<select value={manualLocation} onChange={(e) => setManualLocation(e.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"><option value="Cuito">Cuito</option><option value="Cunhinga">Cunhinga</option></select></label>
              <label className="block space-y-1 text-sm font-semibold">Bairro ou ponto de referência<input value={manualPickupArea} onChange={(e) => setManualPickupArea(e.target.value)} required maxLength={240} placeholder="Ex.: perto da escola, mercado ou paragem" className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"/></label>
              <button type="button" disabled={manualPickupArea.trim().length < 2} onClick={() => { const p = manualLocation === "Cunhinga" ? {lat:-12.23386,lng:16.78177} : {lat:-12.3833,lng:16.9333}; setPosition(p); setLocationAccuracy(null); setManualMode(true); setPickup(manualPickupArea.trim()); setGeoError(null); setPhase("choose"); }} className="min-h-11 w-full rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50">Continuar com localização aproximada</button>
              <p className="text-xs text-muted-foreground">O mapa usará o centro do município apenas como referência. No pedido, poderás indicar uma distância aproximada para estimar o preço.</p>
            </div>}

          </div>
        )}

        {user && passengerProfile.data && position && ["choose", "form", "waiting", "accepted", "failed"].includes(phase) && (
          <>
            {(
              <Suspense fallback={<div className="h-72 w-full rounded-2xl border border-border bg-card sm:h-80" />}>
                <MototaxiMap
                  apiKey={MAPS_KEY ?? ""}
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
            <div className="rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
              {manualMode ? `Localização aproximada: ${manualPickupArea}, ${manualLocation}` : `Coordenadas GPS: ${position.lat.toFixed(6)}, ${position.lng.toFixed(6)}`}
              {locationAccuracy !== null && <> · Precisão estimada: ±{Math.round(locationAccuracy)} m</>}
              <button type="button" onClick={requestLocation} disabled={locating} className="ml-2 font-bold text-primary">{locating ? "A localizar…" : "Atualizar GPS"}</button>
            </div>
            {phase === "choose" && (
              <div className="space-y-3">
                {serviceArea && !serviceArea.inside && (
                  <div className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                    <div>
                      <p className="font-bold">Estás fora da área de atendimento</p>
                      <p className="mt-1 text-sm text-muted-foreground">A tua localização foi obtida corretamente, mas o Mototáxi Bazar do Bié atende o Cuito e Cunhinga, num raio de {serviceArea.radiusKm} km de cada centro.</p>
                      <p className="mt-1 text-xs text-muted-foreground">Distância aproximada ao centro de {serviceArea.municipality}: {serviceArea.distanceFromCenterKm} km.</p>
                    </div>
                  </div>
                )}
                {serviceArea?.inside && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span>Estás dentro da área de atendimento de {serviceArea.municipality}.</span>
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
                      <p className="mt-2 text-left text-xs text-muted-foreground"><b>Pagamentos aceites:</b> {d.acceptedPaymentMethods.join(" · ")}</p>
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
                {manualMode && <label className="block space-y-1 text-sm font-semibold">Distância aproximada até ao destino (km)<input type="number" min="0.1" max="100" step="0.1" value={manualDistanceKm} onChange={(e) => setManualDistanceKm(e.target.value)} placeholder="Ex.: 3.5" className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"/><span className="text-xs font-normal text-muted-foreground">Se o destino não puder ser medido no mapa, indica uma estimativa. O preço será calculado automaticamente e identificado como aproximado.</span></label>}
                <label className="block space-y-1 text-sm font-semibold">
                  Ponto de encontro (opcional)
                  <input maxLength={240} value={pickup} onChange={(e) => setPickup(e.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" placeholder="Ex.: perto do mercado municipal" />
                </label>
                <label className="block space-y-1 text-sm font-semibold">
                  Forma de pagamento
                  <select required value={selected.acceptedPaymentMethods.includes(paymentMethod) ? paymentMethod : (selected.acceptedPaymentMethods[0] ?? "Dinheiro")} onChange={(e) => setPaymentMethod(e.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm">
                    {selected.acceptedPaymentMethods.map((method) => <option key={method} value={method}>{method}</option>)}
                  </select>
                  <span className="text-xs font-normal text-muted-foreground">Este motoqueiro aceita: {selected.acceptedPaymentMethods.join(" · ")}</span>
                </label>
                <label className="block space-y-1 text-sm font-semibold">
                  Para onde vais? (obrigatório)
                  <input required maxLength={240} value={destination} onChange={(e) => { setDestination(e.target.value); setSelectedDestination(null); }} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" placeholder={destinationMunicipality === "Cunhinga" ? "Ex.: Bairro 4 de Abril, Cunhinga" : "Ex.: Bairro Catraio, Cuito"} autoComplete="off" />
                  {searchingDestinations && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> A procurar bairros, hospitais, escolas, administrações, jardins e paragens do Cuito e de Cunhinga…</p>}
                  {destinationSuggestions.length > 0 && <div className="max-h-56 overflow-y-auto rounded-xl border border-border bg-background shadow-sm" role="listbox" aria-label="Sugestões de bairros e referências do Cuito e Cunhinga">
                    {destinationSuggestions.map((place, index) => <button key={`${place.label}-${index}`} type="button" role="option" onClick={() => { setDestination(place.label); setSelectedDestination(place); setDestinationSuggestions([]); }} className="flex min-h-11 w-full items-start gap-2 border-b border-border/60 px-3 py-2 text-left text-sm last:border-0 hover:bg-secondary">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span><span className="block font-semibold">{place.label}</span>{place.category && <span className="block text-xs text-muted-foreground">{place.category}</span>}</span>
                    </button>)}
                  </div>}
                  <p className="text-xs text-muted-foreground">As sugestões incluem os dois municípios, mesmo que estejas no outro. Experimenta pesquisar: hospital, escola, administração, jardim ou paragem.</p>
                  {quoting && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> A localizar o destino e calcular a distância…</p>}
                  {quoteError && <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">{quoteError}</p>}
                  <button type="button" onClick={() => setManualDestinationDistance((value) => !value)} className="text-left text-xs font-bold text-primary">{manualDestinationDistance ? "Usar cálculo pelo mapa" : "Não encontraste o bairro no mapa? Informar distância aproximada"}</button>
                  {manualDestinationDistance && <label className="block space-y-1 text-sm font-semibold">Distância aproximada até ao destino (km)<input type="number" min="0.1" max="100" step="0.1" value={manualDistanceKm} onChange={(e) => setManualDistanceKm(e.target.value)} placeholder="Ex.: 3.5" className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"/><span className="text-xs font-normal text-muted-foreground">Podes indicar o bairro mesmo que ele não exista no mapa. O preço será calculado automaticamente pela distância indicada.</span></label>}
                  {quote && quoteFor === destination.trim() && <div className="space-y-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm"><p className="font-bold">Estimativa automática: {quote.fareKz.toLocaleString("pt-AO")} Kz</p><p>Distância aproximada: {quote.distanceKm.toLocaleString("pt-AO")} km ({quote.distanceSource}).</p><p className="text-xs text-muted-foreground">Destino localizado: {quote.resolvedDestination}</p><p className="text-xs text-muted-foreground">{quote.rateText}. O valor final pode variar conforme o percurso real.</p></div>}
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
                <p className="flex items-center gap-2 font-display text-lg font-black"><CheckCircle2 className="h-5 w-5 text-primary" />
                  {({ aceite: "Viagem aceite", a_caminho: "Motoqueiro a caminho", chegou_passageiro: "Motoqueiro chegou ao passageiro", em_viagem: "Viagem em andamento", concluida: "Viagem concluída" } as Record<string,string>)[rideStatus.data?.status ?? ""] ?? "Estado da viagem"}
                </p>
                <div className="rounded-xl bg-background p-3">
                  <p className="font-bold">{acceptedDriver.fullName}</p>
                  <p className="text-sm text-muted-foreground">{vehicleText(acceptedDriver.vehicle)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">⭐ {acceptedDriver.rating > 0 ? acceptedDriver.rating.toFixed(1) : "Novo"} · {acceptedDriver.tripsCount} viagens</p>
                  <p className="mt-2 text-sm">Destino: {rideStatus.data?.destination || destination || "Não indicado"}</p>
                  {rideStatus.data?.distanceMeters != null && <p className="text-sm">Distância estimada: {(rideStatus.data.distanceMeters / 1000).toLocaleString("pt-AO", { maximumFractionDigits: 1 })} km</p>}
                  {rideStatus.data?.fareKz != null && <p className="text-lg font-black">{rideStatus.data.fareKz.toLocaleString("pt-AO")} Kz (estimativa)</p>}
                </div>
                <div className="space-y-2 rounded-xl bg-background p-3">
                  <p className="font-bold text-sm">Histórico da viagem</p>
                  {((rideStatus.data?.events ?? []) as Array<{status?:string;at?:string;label?:string}>).map((event, index) => (
                    <div key={event.status + "-" + index} className="flex gap-2 text-xs">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <div><p className="font-semibold">{event.label ?? event.status}</p><p className="text-muted-foreground">{event.at ? new Date(event.at).toLocaleString("pt-AO") : ""}</p></div>
                    </div>
                  ))}
                </div>
                {acceptedDriver.phone && <a href={`tel:${acceptedDriver.phone}`} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground"><Phone className="h-4 w-4" /> Ligar ao motoqueiro</a>}
                {rideStatus.data?.status === "concluida" && (
                  <div className="space-y-3 rounded-xl border border-border bg-background p-4">
                    {rideStatus.data.reviewSubmitted ? (
                      <div className="space-y-1 text-center">
                        <p className="font-bold text-emerald-600">Obrigado pela tua avaliação!</p>
                        <p className="text-sm">A tua classificação: {"★".repeat(rideStatus.data.reviewRating ?? 0)}{"☆".repeat(5 - (rideStatus.data.reviewRating ?? 0))}</p>
                        <p className="text-xs text-muted-foreground">A avaliação contribui para a classificação deste motoqueiro nas próximas viagens.</p>
                      </div>
                    ) : (
                      <>
                        <div><p className="font-bold">Como foi a tua viagem?</p><p className="text-sm text-muted-foreground">Avalia o serviço do motoqueiro para ajudar os próximos passageiros.</p></div>
                        <div className="grid grid-cols-5 gap-1">
                          {[{n:1,label:"Muito má"},{n:2,label:"Má"},{n:3,label:"Regular"},{n:4,label:"Boa"},{n:5,label:"Excelente"}].map((item) => (
                            <button key={item.n} type="button" onClick={() => setReviewRating(item.n)} aria-pressed={reviewRating === item.n} className={`flex min-h-16 flex-col items-center justify-center gap-1 rounded-lg border p-1 text-xs ${reviewRating === item.n ? "border-primary bg-primary/10 text-primary" : "border-border"}`}>
                              <Star className={`h-5 w-5 ${reviewRating >= item.n ? "fill-current" : ""}`} /><span>{item.label}</span>
                            </button>
                          ))}
                        </div>
                        <textarea value={reviewComment} onChange={(e) => setReviewComment(e.target.value)} maxLength={500} rows={2} placeholder="Comentário (opcional)" className="w-full rounded-xl border border-border bg-background p-3 text-sm" />
                        <button onClick={submitReview} disabled={reviewSending} className="min-h-11 w-full rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-60">{reviewSending ? "A guardar avaliação…" : "Enviar avaliação"}</button>
                      </>
                    )}
                  </div>
                )}
                {(rideStatus.data?.status === "concluida") && <button onClick={() => { localStorage.removeItem(RIDE_KEY); setRide(null); setSelected(null); setDestination(""); setSelectedDestination(null); setDestinationSuggestions([]); setQuote(null); setPhase("choose"); }} className="w-full rounded-xl border border-border px-4 py-3 text-sm font-bold">Concluir e voltar à lista</button>}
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
