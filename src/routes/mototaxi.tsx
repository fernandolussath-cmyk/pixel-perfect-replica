import { createFileRoute, Link } from "@tanstack/react-router";
import { seoHead } from "@/lib/seo";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useSession } from "@/hooks/use-session";
import { supabase } from "@/integrations/supabase/client";
import { lazy, Suspense, useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Bike, CarFront, CheckCircle2, Loader2, MapPin, Phone, Star, XCircle } from "lucide-react";
import { toast } from "sonner";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { OpenStreetMapLiveMap } from "@/components/openstreetmap-live-map";
import { subscribeToRideLive, type RideLiveEvent } from "@/lib/transport-live";
import { useMunicipalities } from "@/lib/queries";
import { ProvinceMunicipalitySelect } from "@/components/ProvinceMunicipalitySelect";
import {
  cancelRideRequest,
  createRideRequest,
  getRideStatus,
  listNearbyDrivers,
  getMyPassengerProfile,
  quoteMototaxiRide,
  respondToMototaxiFareProposal,
  searchMototaxiPlaces,
  submitMototaxiReview,
} from "@/lib/mototaxi.functions";

const MototaxiMap = lazy(() => import("@/components/mototaxi-map"));

export const Route = createFileRoute("/mototaxi")({
  head: () => seoHead({ path: "/mototaxi", title: "Bazar do Bié Transportes — Angola", description: "Encontra motoristas de mota ou carro em Angola e solicita uma viagem perto de ti." }),

  component: MototaxiPassengerPage,
});

type NearbyDriver = {
  id: string;
  fullName: string;
  photoUrl: string | null;
  vehiclePhotoUrl: string | null;
  vehicleType: "moto" | "carro";
  rating: number;
  tripsCount: number;
  acceptedPaymentMethods: string[];
  vehicle: { make: string; model: string; color: string; plate: string };
  municipality: string;
  distanceKm: number;
};

type RideRef = { requestId: string; token: string };
type RideQuote = { foundOnMap: boolean; priceMode: "automatic" | "driver_proposal"; vehicleType: "moto" | "carro"; destinationLat: number | null; destinationLng: number | null; resolvedDestination: string; distanceMeters: number | null; distanceKm: number | null; fareKz: number | null; distanceSource: string; rateText: string };
type DestinationSuggestion = { label: string; lat: number; lng: number; category?: string };
type Phase = "locate" | "choose" | "form" | "waiting" | "accepted" | "failed";

const RIDE_KEY = "mototaxi-ride-v1";
const FLOW_KEY = "mototaxi-passenger-flow-v1";
const MAPS_KEY = import.meta.env["VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY"] as string | undefined;

function vehicleText(v: NearbyDriver["vehicle"]) {
  const parts = [v.make, v.model, v.color, v.plate].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Veículo sem identificação indicada";
}

function isMototaxiAuthError(error: unknown) {
  const value = error as { status?: unknown; statusCode?: unknown; message?: unknown } | null;
  const status = value && (value.status ?? value.statusCode);
  const message = error instanceof Error ? error.message : typeof value?.message === "string" ? value.message : String(error);
  return status === 401 || status === 403 || /unauthori[sz]ed|invalid token|no authorization header|jwt expired|token (has )?expired|session (is )?expired/i.test(message);
}

// A pré-visualização pode partilhar a sessão do editor; o domínio público tem
// sessão própria. Se o token público expirou, renova-o uma vez e repete a
// operação sem contornar as verificações do servidor.
async function withFreshMototaxiSession<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (!isMototaxiAuthError(error)) throw error;
    const { data, error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError || !data.session) {
      throw new Error("A sessão do site público não está ativa ou expirou. Entra novamente em bazardobie.shop e regressa ao Mototáxi.");
    }
    try {
      return await operation();
    } catch (retryError) {
      if (isMototaxiAuthError(retryError)) {
        throw new Error("Não foi possível validar a sessão deste navegador. Entra novamente no site público e tenta outra vez.");
      }
      throw retryError;
    }
  }
}

function MototaxiPassengerPage() {
  const runListNearby = useServerFn(listNearbyDrivers);
  const runCreate = useServerFn(createRideRequest);
  const runStatus = useServerFn(getRideStatus);
  const runCancel = useServerFn(cancelRideRequest);
  const runPassengerProfile = useServerFn(getMyPassengerProfile);
  const runQuote = useServerFn(quoteMototaxiRide);
  const runRespondProposal = useServerFn(respondToMototaxiFareProposal);
  const runSearchPlaces = useServerFn(searchMototaxiPlaces);
  const runReview = useServerFn(submitMototaxiReview);
  const { user } = useSession();
  const { data: municipalities } = useMunicipalities();

  const [phase, setPhase] = useState<Phase>("locate");
  const [flowRestored, setFlowRestored] = useState(false);
  const [position, setPosition] = useState<{ lat: number; lng: number } | null>(null);
  const [locationAccuracy, setLocationAccuracy] = useState<number | null>(null);
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [manualLocationOpen, setManualLocationOpen] = useState(false);
  const [manualLocation, setManualLocation] = useState("Kuito");
  const [manualProvince, setManualProvince] = useState("Bié");
  const [manualPickupArea, setManualPickupArea] = useState("");
  const [manualMode, setManualMode] = useState(false);
  const [vehicleType, setVehicleType] = useState<"moto" | "carro">("moto");
  const [proposalDecisionBusy, setProposalDecisionBusy] = useState(false);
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
  const [quoteRetry, setQuoteRetry] = useState(0);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSending, setReviewSending] = useState(false);
  const [liveLocation, setLiveLocation] = useState<RideLiveEvent | null>(null);
  const [liveConnectionState, setLiveConnectionState] = useState<"idle" | "connecting" | "connected" | "error">("idle");

  const passengerProfile = useQuery({
    queryKey: ["mototaxi-passenger-profile", user?.id],
    enabled: !!user,
    queryFn: async () => withFreshMototaxiSession(() => runPassengerProfile()),
  });

  // Retoma o pedido em aberto ao recarregar a página.
  useEffect(() => {
    try {
      const savedRide = localStorage.getItem(RIDE_KEY);
      if (savedRide) setRide(JSON.parse(savedRide) as RideRef);
    } catch {
      /* ignora */
    }

    // Se o navegador ou a aplicação recarregar durante a escolha do motoqueiro,
    // recupera a localização e o formulário em vez de obrigar o passageiro a
    // começar tudo de novo.
    try {
      const savedFlow = localStorage.getItem(FLOW_KEY);
      if (savedFlow) {
        const flow = JSON.parse(savedFlow) as {
          phase?: Phase;
          position?: { lat: number; lng: number } | null;
          selected?: NearbyDriver | null;
          manualMode?: boolean;
          pickup?: string;
          manualLocation?: string;
          manualPickupArea?: string;
        };
        if (flow.position && Number.isFinite(flow.position.lat) && Number.isFinite(flow.position.lng)) {
          setPosition(flow.position);
          if (flow.selected) setSelected(flow.selected);
          setManualMode(Boolean(flow.manualMode));
          if (flow.pickup) setPickup(flow.pickup);
          if (flow.manualLocation) setManualLocation(flow.manualLocation);
          if (flow.manualPickupArea) setManualPickupArea(flow.manualPickupArea);
          setPhase(flow.selected ? "form" : (flow.phase === "form" ? "choose" : (flow.phase ?? "choose")));
        }
      }
    } catch {
      /* ignora dados de sessão inválidos */
    } finally {
      setFlowRestored(true);
    }
  }, []);

  // Guarda o passo atual. Assim, um reload inesperado não perde o destino que
  // o passageiro estava prestes a preencher nem o motoqueiro que selecionou.
  useEffect(() => {
    if (!flowRestored) return;
    try {
      if (!position || phase === "locate") {
        localStorage.removeItem(FLOW_KEY);
        return;
      }
      localStorage.setItem(FLOW_KEY, JSON.stringify({
        phase: phase === "form" ? "form" : phase,
        position,
        selected,
        manualMode,
        pickup,
        manualLocation,
        manualPickupArea,
      }));
    } catch {
      /* armazenamento indisponível: o fluxo continua normalmente */
    }
  }, [flowRestored, phase, position, selected, manualMode, pickup, manualLocation, manualPickupArea]);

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

  // Define os dados derivados antes dos effects que os usam nas dependências.
  // Declarados abaixo dos effects, causariam ReferenceError na renderização (Temporal Dead Zone).
  const availableDrivers = nearby.data?.drivers ?? [];
  const drivers = availableDrivers.filter((driver) => driver.vehicleType === vehicleType);
  const serviceArea = nearby.data?.serviceArea;
  const acceptedDriver = rideStatus.data?.driver ?? null;

  useEffect(() => {
    const status = rideStatus.data?.status;
    const active = ["aceite", "a_caminho", "chegou_passageiro", "em_viagem"].includes(status ?? "");
    if (!ride || !active) {
      setLiveLocation(null);
      setLiveConnectionState("idle");
      return;
    }
    let cancelled = false;
    let close: (() => void) | undefined;
    setLiveConnectionState("connecting");
    void subscribeToRideLive({
      rideId: ride.requestId,
      passengerToken: ride.token,
      onEvent: (event) => {
        if (cancelled) return;
        if (event.type === "location" && typeof event.lat === "number" && typeof event.lng === "number") {
          setLiveLocation(event);
          setLiveConnectionState("connected");
        } else if (event.type === "connected") {
          setLiveConnectionState("connected");
        }
      },
      onError: () => {
        if (!cancelled) setLiveConnectionState("error");
      },
    }).then((stop) => {
      if (cancelled) stop();
      else close = stop;
    }).catch(() => {
      if (!cancelled) setLiveConnectionState("error");
    });
    return () => {
      cancelled = true;
      close?.();
    };
  }, [ride?.requestId, ride?.token, rideStatus.data?.status]);
  // QR Bazar Seguro: quando o passageiro lê o cartão de um motorista,
  // retoma o pedido já com esse motorista seleccionado.
  useEffect(() => {
    let target: { category?: string; holderId?: string; lat?: number | null; lng?: number | null } | null = null;
    try {
      const raw = sessionStorage.getItem("bazar-seguro-trip-context-v1");
      if (raw) target = JSON.parse(raw);
    } catch { target = null; }
    if (!target || target.category !== "motorista" || !target.holderId) return;
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => setPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => toast.error("Activa a localização para continuar o pedido iniciado pelo QR."),
        { enableHighAccuracy: true, timeout: 15000 },
      );
    }
  }, []);

  useEffect(() => {
    if (!availableDrivers.length) return;
    try {
      const raw = sessionStorage.getItem("bazar-seguro-trip-context-v1");
      if (!raw) return;
      const target = JSON.parse(raw) as { category?: string; holderId?: string };
      if (target.category !== "motorista" || !target.holderId) return;
      const driver = availableDrivers.find((item) => item.id === target.holderId);
      if (driver) {
        setSelected(driver);
        setVehicleType(driver.vehicleType);
        setPhase("form");
        sessionStorage.removeItem("bazar-seguro-trip-context-v1");
        toast.success("Motorista identificado pelo cartão Bazar Seguro. Indica o destino.");
      }
    } catch { /* ignora contexto QR inválido */ }
  }, [availableDrivers]);


  useEffect(() => {
    const status = rideStatus.data?.status;
    if (!status) return;
    if (["aceite", "a_caminho", "chegou_passageiro", "em_viagem", "concluida"].includes(status)) {
      setPhase("accepted");
    } else if (status === "recusado" || status === "expirado" || status === "cancelado") {
      localStorage.removeItem(RIDE_KEY);
      setPhase("choose");
      if (status === "recusado") toast.info("O pedido foi recusado ou a proposta não foi aceite. Podes escolher outro motorista.");
      if (status === "expirado") toast.info("O pedido expirou. Escolhe outro motorista.");
    }
  }, [rideStatus.data?.status]);

  // Pesquisa destinos automaticamente e mantém o formulário utilizável em telemóveis.
  useEffect(() => {
    const query = destination.trim();
    if (query.length < 2 || phase !== "form") {
      setDestinationSuggestions([]);
      setSearchingDestinations(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearchingDestinations(true);
      try {
        const result = await withFreshMototaxiSession(() => runSearchPlaces({ data: { query, municipality: serviceArea?.municipality || "Angola" } }));
        if (!cancelled) setDestinationSuggestions(result.places ?? []);
      } catch {
        if (!cancelled) setDestinationSuggestions([]);
      } finally {
        if (!cancelled) setSearchingDestinations(false);
      }
    }, 450);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [destination, phase, runSearchPlaces, serviceArea?.municipality]);

  // Se o destino existir no mapa, o servidor calcula a tarifa. Caso contrário,
  // o pedido fica à espera de uma proposta de preço do motorista.
  useEffect(() => {
    const query = destination.trim();
    if (phase !== "form" || query.length < 2 || !position || !selected) {
      setQuote(null);
      setQuoteFor("");
      setQuoteError(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setQuoting(true);
      setQuoteError(null);
      try {
        const result = await withFreshMototaxiSession(() => runQuote({ data: {
          pickupLat: position.lat,
          pickupLng: position.lng,
          destinationDescription: query,
          municipality: serviceArea?.municipality || "Angola",
          vehicleType,
          ...(selectedDestination ? {
            destinationLat: selectedDestination.lat,
            destinationLng: selectedDestination.lng,
            resolvedDestination: selectedDestination.label,
          } : {}),
        } }));
        if (!cancelled) {
          setQuote(result);
          setQuoteFor(query);
        }
      } catch (error) {
        if (!cancelled) {
          setQuote(null);
          setQuoteFor("");
          setQuoteError(error instanceof Error ? error.message : "Não foi possível consultar o mapa. Tenta novamente.");
        }
      } finally {
        if (!cancelled) setQuoting(false);
      }
    }, 350);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [destination, selectedDestination, phase, position, selected, runQuote, serviceArea?.municipality, quoteRetry, vehicleType]);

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
          setGeoError("O Chrome recusou a localização deste endereço. No Chrome, abre as informações do site (ícone junto ao endereço) → Permissões → Localização → Permitir; confirma também que a localização do telemóvel está ligada. Depois toca em Tentar novamente. Em alternativa, usa a localização manual abaixo.");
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
      toast.error("Indica o bairro ou destino e aguarda a verificação do mapa.");
      return;
    }
    setSending(true);
    setRequestError(null);
    try {
      const result = await withFreshMototaxiSession(() => runCreate({
        data: {
          driverId: selected.id,
          passengerName: passengerProfile.data?.full_name ?? "",
          passengerPhone: passengerProfile.data?.phone ?? "",
          pickupLat: position.lat,
          pickupLng: position.lng,
          pickupDescription: pickup.trim(),
          destinationDescription: destination.trim(),
          priceMode: quote.priceMode,
          ...(quote.destinationLat != null && quote.destinationLng != null ? { destinationLat: quote.destinationLat, destinationLng: quote.destinationLng } : {}),
          paymentMethod: selected.acceptedPaymentMethods.includes(paymentMethod) ? paymentMethod : (selected.acceptedPaymentMethods[0] ?? "Dinheiro"),
        },
      }));
      const ref = { requestId: result.requestId, token: result.token };
      localStorage.setItem(RIDE_KEY, JSON.stringify(ref));
      setRide(ref);
      setPhase("waiting");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Não foi possível pedir a viagem. Verifica a ligação e tenta novamente.";
      setRequestError(message);
      toast.error(message);
    } finally {
      setSending(false);
    }
  }

  async function respondToProposal(accept: boolean) {
    if (!ride) return;
    setProposalDecisionBusy(true);
    try {
      const result = await runRespondProposal({ data: { requestId: ride.requestId, token: ride.token, accept } });
      toast.success(result.accepted ? "Proposta aceite. A viagem está confirmada e o motorista foi notificado." : "Proposta recusada. Podes escolher outro motorista.");
      await rideStatus.refetch();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível responder à proposta.");
      await rideStatus.refetch();
    } finally {
      setProposalDecisionBusy(false);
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


  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-5">
        <div className="flex items-center gap-2">
          <CarFront className="h-6 w-6 text-primary" />
          <h1 className="font-display text-2xl font-black">Bazar do Bié Transportes</h1>
          <span className="ml-auto rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-bold text-primary">
            Angola
          </span>
          {user && <Link to="/mototaxi-passageiro" className="text-xs font-bold text-primary">Minha área</Link>}
        </div>
        <p className="text-sm text-muted-foreground">
          Permite a localização onde quer que estejas. Procuramos motoristas disponíveis num raio de 15 km da tua posição, em qualquer província de Angola.
        </p>

        {!user && (
          <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
            <p className="text-sm font-semibold text-foreground">Cadastro necessário para pedir viagem.</p>
          </div>
        )}

        {user && passengerProfile.isError && (
          <div className="space-y-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4">
            <h2 className="font-display text-lg font-black">Não foi possível validar o cadastro neste navegador</h2>
            <p className="text-sm text-muted-foreground">{passengerProfile.error instanceof Error ? passengerProfile.error.message : "Verifica a sessão e a ligação à internet."}</p>
            <button type="button" onClick={() => void passengerProfile.refetch()} disabled={passengerProfile.isFetching} className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-border px-4 py-2 text-sm font-bold disabled:opacity-50">{passengerProfile.isFetching ? "A verificar…" : "Tentar novamente"}</button>
            <Link to="/auth" className="block text-center text-sm font-bold text-primary">Entrar novamente no site público</Link>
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
              Precisamos da tua localização para mostrar os motoristas disponíveis perto de ti.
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
            <p className="text-xs text-muted-foreground">A localização só é usada para encontrar motoristas próximos. Podes solicitar viagens em qualquer província de Angola.</p>
            <button type="button" onClick={() => setManualLocationOpen((open) => !open)} className="w-full rounded-xl border border-border px-4 py-3 text-sm font-bold">{manualLocationOpen ? "Fechar localização manual" : "Não consigo localizar-me no mapa"}</button>
            {manualLocationOpen && <div className="space-y-3 rounded-xl border border-border p-3">
              <p className="text-sm font-semibold">Indica a zona aproximada onde estás</p>
              <ProvinceMunicipalitySelect municipalities={municipalities ?? []} value={manualLocation} onChange={setManualLocation} onProvinceChange={setManualProvince} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" provinceLabel="Província" municipalityLabel="Município"/>
              <label className="block space-y-1 text-sm font-semibold">Bairro ou ponto de referência<input value={manualPickupArea} onChange={(e) => setManualPickupArea(e.target.value)} required maxLength={240} placeholder="Ex.: perto da escola, mercado ou paragem" className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm"/></label>
              <button type="button" disabled={manualPickupArea.trim().length < 2} onClick={async () => { try { const result = await runSearchPlaces({ data: { query: `${manualPickupArea.trim()}, ${manualLocation}, ${manualProvince}`, municipality: manualLocation } }); const place = result.places[0]; if (!place) throw new Error("Não foi possível localizar esse endereço no mapa. Indica uma rua ou referência mais conhecida."); setPosition({ lat: place.lat, lng: place.lng }); setLocationAccuracy(null); setManualMode(true); setPickup(`${manualPickupArea.trim()}, ${manualLocation}, ${manualProvince}`); setGeoError(null); setPhase("choose"); } catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível localizar o endereço."); } }} className="min-h-11 w-full rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50">Continuar com localização aproximada</button>
              <p className="text-xs text-muted-foreground">O endereço indicado será localizado no mapa para procurar motoristas próximos. Se o destino não aparecer, o motorista poderá propor o preço.</p>
            </div>}

          </div>
        )}

        {user && passengerProfile.data && position && ["choose", "form", "waiting", "accepted", "failed"].includes(phase) && (
          <>
            {phase === "choose" && (
              <section className="space-y-3 rounded-2xl border border-primary/25 bg-card p-4">
                <p className="font-display text-lg font-black">Como queres viajar?</p>
                <div className="grid grid-cols-2 gap-3">
                  <button type="button" aria-pressed={vehicleType === "moto"} onClick={() => { setVehicleType("moto"); setSelected(null); }} className={`flex min-h-20 flex-col items-center justify-center gap-2 rounded-xl border p-3 font-bold ${vehicleType === "moto" ? "border-primary bg-primary/10 text-primary" : "border-border"}`}>
                    <Bike className="h-7 w-7" /> Moto
                  </button>
                  <button type="button" aria-pressed={vehicleType === "carro"} onClick={() => { setVehicleType("carro"); setSelected(null); }} className={`flex min-h-20 flex-col items-center justify-center gap-2 rounded-xl border p-3 font-bold ${vehicleType === "carro" ? "border-primary bg-primary/10 text-primary" : "border-border"}`}>
                    <CarFront className="h-7 w-7" /> Carro
                    
                  </button>
                </div>
              </section>
            )}
            {(
              <Suspense fallback={<div className="h-72 w-full rounded-2xl border border-border bg-card sm:h-80" />}>
                <MototaxiMap
                  apiKey={MAPS_KEY ?? ""}
                  center={position}
                  passenger={position}
                  drivers={drivers.map((d) => ({ id: d.id, lat: d.lat, lng: d.lng, fullName: d.fullName, vehicleType: d.vehicleType }))}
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
                      <p className="mt-1 text-sm text-muted-foreground">A tua localização foi obtida corretamente, mas o Bazar do Bié Transportes procura motoristas num raio de {serviceArea.radiusKm} km da tua localização, em todo o território nacional.</p>
                      <p className="mt-1 text-xs text-muted-foreground">A localização é usada para encontrar motoristas próximos.</p>
                    </div>
                  </div>
                )}
                {serviceArea?.inside && (
                  <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span>Estamos a procurar motoristas disponíveis perto de ti em Angola.</span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-black">Motoristas disponíveis</h2>
                  <button onClick={requestLocation} className="text-xs font-semibold text-primary">
                    Atualizar localização
                  </button>
                </div>
                {nearby.isLoading && <p className="text-sm text-muted-foreground">A procurar motoristas…</p>}
                {nearby.isError && (
                  <div className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
                    <p className="font-semibold">Não foi possível consultar os motoristas disponíveis.</p>
                    <p className="text-muted-foreground">{nearby.error instanceof Error ? nearby.error.message : "Verifica a ligação e tenta novamente."}</p>
                    <button type="button" onClick={() => void nearby.refetch()} disabled={nearby.isFetching} className="font-bold underline disabled:opacity-50">{nearby.isFetching ? "A atualizar…" : "Tentar novamente"}</button>
                  </div>
                )}
                {!nearby.isLoading && !nearby.isError && drivers.length === 0 && (
                  <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
                    Ainda não há motoristas deste tipo disponíveis perto de ti. Volta a tentar dentro de alguns minutos.
                  </p>
                )}
                <div className="grid w-full min-w-0 grid-cols-1 gap-3">
                  {drivers.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setSelected(d)}
                      className={`block w-full min-w-0 rounded-2xl border p-3 text-left transition ${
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
                      {d.vehiclePhotoUrl && <img src={d.vehiclePhotoUrl} alt={"Veículo de " + d.fullName} className="mt-3 h-24 w-full rounded-xl object-cover" />}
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
                    type="button"
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setPhase("form");
                    }}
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
                  Forma de pagamento
                  <select required value={selected.acceptedPaymentMethods.includes(paymentMethod) ? paymentMethod : (selected.acceptedPaymentMethods[0] ?? "Dinheiro")} onChange={(e) => setPaymentMethod(e.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm">
                    {selected.acceptedPaymentMethods.map((method) => <option key={method} value={method}>{method}</option>)}
                  </select>
                  <span className="text-xs font-normal text-muted-foreground">Este motorista aceita: {selected.acceptedPaymentMethods.join(" · ")}</span>
                </label>
                <label className="block space-y-1 text-sm font-semibold">
                  Para onde vais? (obrigatório)
                  <input required maxLength={240} value={destination} onChange={(e) => { setDestination(e.target.value); setSelectedDestination(null); }} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" placeholder="Ex.: bairro, rua ou ponto de referência em Angola" autoComplete="off" />
                  {searchingDestinations && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> A procurar bairros, hospitais, escolas e outros locais em Angola…</p>}
                  {destinationSuggestions.length > 0 && <div className="max-h-56 overflow-y-auto rounded-xl border border-border bg-background shadow-sm" role="listbox" aria-label="Sugestões de locais em Angola">
                    {destinationSuggestions.map((place, index) => <button key={`${place.label}-${index}`} type="button" role="option" onClick={() => { setDestination(place.label); setSelectedDestination(place); setDestinationSuggestions([]); }} className="flex min-h-11 w-full items-start gap-2 border-b border-border/60 px-3 py-2 text-left text-sm last:border-0 hover:bg-secondary">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><span><span className="block font-semibold">{place.label}</span>{place.category && <span className="block text-xs text-muted-foreground">{place.category}</span>}</span>
                    </button>)}
                  </div>}
                  <p className="text-xs text-muted-foreground">As sugestões incluem os dois municípios, mesmo que estejas no outro. Experimenta pesquisar: hospital, escola, administração, jardim ou paragem.</p>
                  {quoting && <p className="flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> A localizar o destino e calcular a distância…</p>}
                  {quoteError && <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm"><p>{quoteError}</p><button type="button" onClick={() => setQuoteRetry((value) => value + 1)} disabled={quoting} className="font-bold underline disabled:opacity-50">{quoting ? "A consultar…" : "Tentar consultar o mapa novamente"}</button></div>}
                  {quote && quoteFor === destination.trim() && quote.foundOnMap && quote.fareKz !== null && quote.distanceKm !== null && <div className="space-y-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm"><p className="font-bold">Preço automático: {quote.fareKz.toLocaleString("pt-AO")} Kz</p><p>Distância estimada: {quote.distanceKm.toLocaleString("pt-AO")} km ({quote.distanceSource}).</p><p className="text-xs text-muted-foreground">Destino localizado: {quote.resolvedDestination}</p><p className="text-xs text-muted-foreground">{quote.rateText}. O valor usa o percurso rodoviário estimado.</p></div>}
                  {quote && quoteFor === destination.trim() && !quote.foundOnMap && <div className="space-y-1 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm"><p className="font-bold">Este bairro ou localidade não apareceu no mapa.</p><p>Não precisas de indicar quilómetros. O motorista vai analisar o local e enviar uma proposta de preço. A viagem só continua se aceitares o valor.</p></div>}
                </label>
                {requestError && <div className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm" role="alert"><p className="font-semibold">O pedido não foi enviado.</p><p>{requestError}</p>{/sessão|entra novamente|validar a sessão/i.test(requestError) && <Link to="/auth" className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border px-3 py-2 font-bold text-primary">Entrar novamente</Link>}<p className="text-xs text-muted-foreground">Os requisitos de cadastro, BI verificado e disponibilidade do motorista continuam obrigatórios.</p></div>}
                <button disabled={sending} className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">
                  {sending ? "A enviar pedido…" : requestError ? "Tentar enviar pedido novamente" : "Enviar pedido de viagem"}
                </button>
                <button type="button" onClick={() => setPhase("choose")} className="w-full text-xs font-semibold text-muted-foreground">
                  Escolher outro motorista
                </button>
              </form>
            )}

            {phase === "waiting" && (
              <div className="space-y-3 rounded-2xl border border-border bg-card p-4 text-center">
                {rideStatus.isError ? (
                  <div className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-left text-sm">
                    <p className="font-bold">Não foi possível atualizar o estado do pedido.</p>
                    <p className="text-muted-foreground">{rideStatus.error instanceof Error ? rideStatus.error.message : "Verifica a ligação à internet e tenta novamente."}</p>
                    <button type="button" onClick={() => void rideStatus.refetch()} disabled={rideStatus.isFetching} className="font-bold underline disabled:opacity-50">{rideStatus.isFetching ? "A atualizar…" : "Tentar novamente"}</button>
                  </div>
                ) : rideStatus.data?.status === "proposta_enviada" && rideStatus.data.proposedFareKz !== null ? (
                  <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4 text-left">
                    <p className="font-bold">Proposta de preço recebida</p>
                    <p className="text-sm text-muted-foreground">O motorista {acceptedDriver?.fullName ? acceptedDriver.fullName + " " : ""}propõe:</p>
                    <p className="text-2xl font-black">{rideStatus.data.proposedFareKz.toLocaleString("pt-AO")} Kz</p>
                    <p className="text-sm">Ao aceitar, confirmas este preço e a viagem fica confirmada. Se recusares, podes escolher outro motorista.</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" disabled={proposalDecisionBusy} onClick={() => void respondToProposal(true)} className="min-h-11 rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50">{proposalDecisionBusy ? "A enviar…" : "Aceitar preço"}</button>
                      <button type="button" disabled={proposalDecisionBusy} onClick={() => void respondToProposal(false)} className="min-h-11 rounded-xl border border-border px-3 py-2 text-sm font-bold disabled:opacity-50">Recusar proposta</button>
                    </div>
                  </div>
                ) : (
                  <>
                    <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />
                    <p className="font-bold">{rideStatus.data?.status === "aguarda_proposta" ? "A aguardar que o motorista proponha um preço…" : "A aguardar a resposta do motorista…"}</p>
                    <p className="text-sm text-muted-foreground">{rideStatus.data?.status === "aguarda_proposta" ? "O bairro não apareceu no mapa. O motorista receberá o pedido e indicará o preço; não precisas de informar quilómetros." : "Se o motorista não responder a tempo, o pedido expira automaticamente."}</p>
                  </>
                )}
                <button onClick={cancelRide} className="w-full rounded-xl border border-border px-4 py-2.5 text-sm font-semibold">
                  Cancelar pedido
                </button>
              </div>
            )}

            {phase === "accepted" && acceptedDriver && (
              <div className="space-y-3 rounded-2xl border border-primary/40 bg-primary/10 p-4">
                <p className="flex items-center gap-2 font-display text-lg font-black"><CheckCircle2 className="h-5 w-5 text-primary" />
                  {({ aceite: "Viagem aceite", a_caminho: "Motorista a caminho", chegou_passageiro: "Motorista chegou ao passageiro", em_viagem: "Viagem em andamento", concluida: "Viagem concluída" } as Record<string,string>)[rideStatus.data?.status ?? ""] ?? "Estado da viagem"}
                </p>
                <div className="rounded-xl bg-background p-3">
                  <p className="font-bold">{acceptedDriver.fullName}</p>
                  <p className="text-sm text-muted-foreground">{vehicleText(acceptedDriver.vehicle)}</p>
                  <p className="mt-1 text-xs text-muted-foreground">⭐ {acceptedDriver.rating > 0 ? acceptedDriver.rating.toFixed(1) : "Novo"} · {acceptedDriver.tripsCount} viagens</p>
                  <p className="mt-2 text-sm">Destino: {rideStatus.data?.destination || destination || "Não indicado"}</p>
                  {rideStatus.data?.distanceMeters != null && <p className="text-sm">Distância estimada: {(rideStatus.data.distanceMeters / 1000).toLocaleString("pt-AO", { maximumFractionDigits: 1 })} km</p>}
                  {rideStatus.data?.fareKz != null && <p className="text-lg font-black">{rideStatus.data.fareKz.toLocaleString("pt-AO")} Kz (estimativa)</p>}
                </div>
                <section className="space-y-2 rounded-xl border border-border bg-background p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-bold text-sm">Acompanhamento em tempo real</p>
                    <span className={"rounded-full px-2 py-1 text-[10px] font-bold " + (liveConnectionState === "connected" ? "bg-emerald-500/15 text-emerald-700" : liveConnectionState === "error" ? "bg-destructive/10 text-destructive" : "bg-amber-500/15 text-amber-700")}>
                      {liveConnectionState === "connected" ? "Ligado" : liveConnectionState === "error" ? "Sem ligação" : "A ligar"}
                    </span>
                  </div>
                  <OpenStreetMapLiveMap
                    driver={liveLocation && typeof liveLocation.lat === "number" && typeof liveLocation.lng === "number" ? { lat: liveLocation.lat, lng: liveLocation.lng } : null}
                    passenger={rideStatus.data?.pickupLat != null && rideStatus.data?.pickupLng != null ? { lat: rideStatus.data.pickupLat, lng: rideStatus.data.pickupLng } : position}
                  />
                  {liveLocation?.etaSeconds != null && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="font-bold text-primary">{liveLocation.etaSeconds === 0 ? "Motorista chegou ao ponto de encontro" : "Chegada estimada: " + Math.max(1, Math.ceil(liveLocation.etaSeconds / 60)) + " min"}</span>
                      {liveLocation.distanceMeters != null && <span className="text-xs text-muted-foreground">{(liveLocation.distanceMeters / 1000).toLocaleString("pt-AO", { maximumFractionDigits: 1 })} km</span>}
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {liveLocation?.recordedAt ? "Última posição: " + new Date(liveLocation.recordedAt).toLocaleTimeString("pt-AO") : "A aguardar a primeira posição GPS. O motorista precisa de manter a localização e os dados móveis activos."}
                    {liveLocation?.etaSource === "estimativa" ? " · ETA aproximado por velocidade média." : liveLocation?.etaSource === "osrm" ? " · ETA calculado por percurso viário." : ""}
                  </p>
                </section>
                <div className="space-y-2 rounded-xl bg-background p-3">
                  <p className="font-bold text-sm">Histórico da viagem</p>
                  {((rideStatus.data?.events ?? []) as Array<{status?:string;at?:string;label?:string}>).map((event, index) => (
                    <div key={event.status + "-" + index} className="flex gap-2 text-xs">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <div><p className="font-semibold">{event.label ?? event.status}</p><p className="text-muted-foreground">{event.at ? new Date(event.at).toLocaleString("pt-AO") : ""}</p></div>
                    </div>
                  ))}
                </div>
                {acceptedDriver.phone && <a href={`tel:${acceptedDriver.phone}`} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground"><Phone className="h-4 w-4" /> Ligar ao motorista</a>}
                {rideStatus.data?.status === "concluida" && (
                  <div className="space-y-3 rounded-xl border border-border bg-background p-4">
                    {rideStatus.data.reviewSubmitted ? (
                      <div className="space-y-1 text-center">
                        <p className="font-bold text-emerald-600">Obrigado pela tua avaliação!</p>
                        <p className="text-sm">A tua classificação: {"★".repeat(rideStatus.data.reviewRating ?? 0)}{"☆".repeat(5 - (rideStatus.data.reviewRating ?? 0))}</p>
                        <p className="text-xs text-muted-foreground">A avaliação contribui para a classificação deste motorista nas próximas viagens.</p>
                      </div>
                    ) : (
                      <>
                        <div><p className="font-bold">Como foi a tua viagem?</p><p className="text-sm text-muted-foreground">Avalia o serviço do motorista para ajudar os próximos passageiros.</p></div>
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
                  Escolher outro motorista
                </button>
              </div>
            )}
          </>
        )}

        <Link to="/mototaxi-motorista" className="block rounded-2xl border border-border bg-card p-3 text-sm font-semibold">
          És motorista? Abre o teu painel de Transportes →
        </Link>
      </main>
      <SiteFooter />
    </div>
  );
}
