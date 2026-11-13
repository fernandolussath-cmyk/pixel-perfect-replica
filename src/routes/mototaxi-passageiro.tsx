import { createFileRoute, Link } from "@tanstack/react-router";
import { NOINDEX } from "@/lib/seo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useSession } from "@/hooks/use-session";
import { getMyPassengerProfile, listNearbyDrivers, listMyIncomingDriverRideRequests, respondToDriverInitiatedRideRequest } from "@/lib/mototaxi.functions";
import { Bike, CarFront, CheckCircle2, Loader2, MapPin, Navigation, ShieldCheck, Star, UserRound } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { ChatLauncher } from "@/components/chat";
import { lazy, Suspense, useState } from "react";

const MototaxiMap = lazy(() => import("@/components/mototaxi-map"));

export const Route = createFileRoute("/mototaxi-passageiro")({
  head: () => ({ meta: [{ title: "Área do Passageiro — Bazar do Bié Transportes" }, NOINDEX] }),

  component: PassengerArea,
});

function PassengerArea() {
  const { user, loading } = useSession();
  const queryClient = useQueryClient();
  const runIncomingRequests = useServerFn(listMyIncomingDriverRideRequests);
  const runRespondIncoming = useServerFn(respondToDriverInitiatedRideRequest);
  const runProfile = useServerFn(getMyPassengerProfile);
  const runNearby = useServerFn(listNearbyDrivers);
  const [position, setPosition] = useState<{lat:number;lng:number} | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [geoSource, setGeoSource] = useState<"gps" | "network" | null>(null);
  const profile = useQuery({
    queryKey: ["mototaxi-passenger-area", user?.id],
    enabled: !!user,
    queryFn: () => runProfile(),
  });
  const incomingRequests = useQuery({
    queryKey: ["mototaxi-incoming-driver-requests", user?.id],
    enabled: !!user,
    queryFn: () => runIncomingRequests(),
    refetchInterval: 5000,
  });

  async function answerIncomingRequest(requestId: string, accept: boolean) {
    try {
      await runRespondIncoming({ data: { requestId, accept } });
      await queryClient.invalidateQueries({ queryKey: ["mototaxi-incoming-driver-requests", user?.id] });
      toast.success(accept ? "Pedido aceite. A viagem foi confirmada." : "Pedido recusado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível responder ao pedido.");
      await queryClient.invalidateQueries({ queryKey: ["mototaxi-incoming-driver-requests", user?.id] });
    }
  }
  const nearby = useQuery({
    queryKey: ["mototaxi-passenger-area-nearby", position?.lat, position?.lng],
    enabled: !!position,
    queryFn: () => runNearby({ data: position! }),
  });
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const selectedDriver = (nearby.data?.drivers ?? []).find((d: any) => d.id === selectedDriverId) ?? nearby.data?.drivers?.[0] ?? null;


  async function locate() {
    setGeoBusy(true);
    setGeoError(null);
    if (!window.isSecureContext || !("geolocation" in navigator)) {
      setGeoBusy(false);
      setGeoError("Abre o Bazar do Bié no Chrome através de HTTPS e ativa a localização do telemóvel.");
      return;
    }

    const setDevicePosition = (p: GeolocationPosition, source: "gps" | "network") => {
      setPosition({ lat: p.coords.latitude, lng: p.coords.longitude });
      setGeoSource(source);
      setGeoBusy(false);
      if (source === "network" || p.coords.accuracy > 100) {
        setGeoError("Localização do dispositivo obtida com precisão aproximada de ±" + Math.round(p.coords.accuracy) + " m. Tenta novamente num local aberto para melhorar.");
      }
    };

    navigator.geolocation.getCurrentPosition(
      p => setDevicePosition(p, "gps"),
      err => {
        if (err.code === err.PERMISSION_DENIED) {
          setGeoBusy(false);
          setGeoError("A permissão de localização foi recusada. Permite o acesso à localização nas definições do navegador.");
          return;
        }
        navigator.geolocation.getCurrentPosition(
          p => setDevicePosition(p, "network"),
          () => {
            setGeoBusy(false);
            setGeoError("Não foi possível obter a localização. Ativa o GPS e tenta novamente num local aberto.");
          },
          { enableHighAccuracy: false, timeout: 7000, maximumAge: 60000 },
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  }

  if (loading) return <Shell><Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" /></Shell>;
  if (!user) return <Shell><div className="rounded-2xl border border-border bg-card p-6 text-center"><UserRound className="mx-auto h-10 w-10 text-primary"/><h1 className="mt-3 font-display text-2xl font-black">Área do Passageiro</h1><p className="mt-2 text-sm text-muted-foreground">Entra na tua conta para consultar o teu cadastro e procurar motoristas de mota ou carro.</p><Link to="/auth" className="mt-4 inline-flex rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground">Entrar</Link></div></Shell>;

  if (profile.isLoading) return <Shell><Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" /></Shell>;

  return <Shell>
    <div className="flex items-center gap-2"><CarFront className="h-6 w-6 text-primary"/><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Transportes</p><h1 className="font-display text-2xl font-black">Área do Passageiro</h1></div></div>

    {!profile.data ? (
      <div className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5">
        <h2 className="font-display text-xl font-black">Completa o teu cadastro</h2>
        <p className="text-sm">Para utilizar o serviço de Transportes, o perfil precisa de nome, telefone, BI e fotografia.</p>
        <Link to="/mototaxi-cadastro" className="inline-flex rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground">Fazer cadastro</Link>
      </div>
    ) : (
      <>
        <section className="rounded-2xl border border-border bg-card p-5">
          <div className="flex flex-wrap items-center gap-4">
            <div className="grid h-20 w-20 place-items-center overflow-hidden rounded-full bg-secondary"><UserRound className="h-8 w-8 text-muted-foreground"/></div>
            <div className="min-w-0 flex-1"><h2 className="font-display text-xl font-black">{profile.data.full_name}</h2><p className="text-sm text-muted-foreground">{profile.data.phone}</p><p className="mt-1 text-xs font-semibold">BI: {profile.data.bi_status === "verificado" ? "Verificado" : profile.data.bi_status === "rejeitado" ? "Rejeitado" : "Pendente de verificação"}</p></div>
            <Link to="/mototaxi-cadastro" className="rounded-xl border border-border px-4 py-2 text-sm font-bold">Atualizar cadastro</Link>
          </div>
          <div className="mt-4 flex items-start gap-2 rounded-xl bg-primary/5 p-3 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary"/><span>O teu BI e os teus dados de identificação são utilizados para segurança e não são mostrados aos outros passageiros.</span></div>
          {profile.data.bi_status !== "verificado" && <div className={"mt-3 rounded-xl p-3 text-sm " + (profile.data.bi_status === "rejeitado" ? "border border-rose-500/30 bg-rose-500/10 text-rose-700" : "border border-amber-500/30 bg-amber-500/10 text-amber-800")}>
            {profile.data.bi_status === "rejeitado" ? "O BI foi rejeitado pelo administrador. Atualiza o cadastro para corrigir os dados." : "O cadastro foi recebido. O administrador precisa verificar o BI antes de poderes procurar e solicitar um motorista."}
          </div>}
        </section>

        {incomingRequests.data?.requests && incomingRequests.data.requests.length > 0 && (
          <section className="space-y-3 rounded-2xl border-2 border-primary/40 bg-primary/5 p-4">
            <div>
              <h2 className="font-display text-lg font-black">Pedidos de viagem recebidos</h2>
              <p className="text-xs text-muted-foreground">Um motorista leu o teu cartão Bazar Seguro e iniciou um pedido. Aceita apenas se estiveres de acordo.</p>
            </div>
            {incomingRequests.data.requests.map((request: any) => (
              <article key={request.id} className="space-y-3 rounded-xl border border-border bg-card p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold">{request.driver?.full_name || "Motorista identificado"}</p>
                  <span className="rounded-full bg-amber-500/15 px-2 py-1 text-xs font-bold">A aguardar a tua decisão</span>
                </div>
                <p className="text-sm">Destino: <b>{request.destination_description}</b></p>
                <p className="text-sm">Origem: {request.pickup_description || "Localização GPS do motorista"}</p>
                <p className="text-lg font-black">{Number(request.fare_estimate_kz || 0).toLocaleString("pt-AO")} Kz</p>
                <p className="text-xs text-muted-foreground">Distância estimada: {((request.estimated_distance_m || 0) / 1000).toLocaleString("pt-AO", { maximumFractionDigits: 1 })} km. O preço é uma estimativa do percurso.</p>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => void answerIncomingRequest(request.id, true)} className="min-h-11 rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground">Aceitar viagem</button>
                  <button type="button" onClick={() => void answerIncomingRequest(request.id, false)} className="min-h-11 rounded-xl border border-border px-3 py-2 text-sm font-semibold">Recusar</button>
                </div>
              </article>
            ))}
          </section>
        )}

        <Link to="/bazar-seguro" className="flex items-center gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 transition hover:bg-primary/10">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><ShieldCheck className="h-5 w-5" /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold">O meu cartão Bazar Seguro</span>
            <span className="mt-1 block text-xs text-muted-foreground">Consulta, verifica ou imprime o teu cartão. A emissão fica disponível depois da validação do BI.</span>
          </span>
          <span className="mr-2 text-xs font-bold text-primary">Ler QR</span>
          <span aria-hidden="true" className="text-primary">›</span>
        </Link>

        <section className="space-y-4">
          <div className="overflow-hidden rounded-[28px] border border-border bg-card shadow-sm">
            <div className="relative h-[360px] bg-secondary sm:h-[430px]">
              {position ? (
                <Suspense fallback={<div className="grid h-full place-items-center"><Loader2 className="h-8 w-8 animate-spin text-primary"/></div>}>
                  <MototaxiMap
                    apiKey={(import.meta.env["VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY"] as string | undefined) ?? ""}
                    center={position}
                    passenger={position}
                    drivers={(nearby.data?.drivers ?? []).map((d: any) => ({ id: d.id, lat: d.lat, lng: d.lng, fullName: d.fullName, vehicleType: d.vehicleType }))}
                    selectedDriverId={selectedDriverId}
                    onSelectDriver={id => setSelectedDriverId(id)}
                  />
                </Suspense>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                  <div className="grid h-16 w-16 place-items-center rounded-full bg-primary/10"><Navigation className="h-8 w-8 text-primary"/></div>
                  <p className="font-display text-xl font-black">Descobre a tua localização</p>
                  <p className="max-w-sm text-sm text-muted-foreground">Ativa a localização para vermos o mapa e os motoristas próximos.</p>
                  <button onClick={locate} disabled={geoBusy} className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">{geoBusy ? "A localizar…" : "Usar a minha localização"}</button>
                </div>
              )}
              <div className="pointer-events-none absolute inset-x-0 top-0 p-4">
                <div className="max-w-xs rounded-2xl bg-background/95 p-4 shadow-lg backdrop-blur">
                  <p className="text-xs font-black uppercase tracking-[0.16em] text-primary">Bazar do Bié Transportes</p>
                  <h2 className="mt-1 font-display text-2xl font-black leading-tight">Saiba quanto custa a sua viagem</h2>
                </div>
              </div>
              {position && <button onClick={locate} disabled={geoBusy} className="absolute bottom-4 right-4 grid h-12 w-12 place-items-center rounded-full bg-background shadow-lg" aria-label="Atualizar localização"><Navigation className="h-5 w-5 text-primary"/></button>}
            </div>

            <div className="space-y-4 p-4 sm:p-5">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-muted-foreground">A tua viagem</p>
                <div className="mt-2 flex items-center gap-3 rounded-2xl bg-secondary/70 p-3">
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary text-primary-foreground"><MapPin className="h-5 w-5"/></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{position ? "A tua localização atual" : "Localização por definir"}</p>
                    <p className="truncate text-xs text-muted-foreground">{geoSource === "network" ? "Localização aproximada do dispositivo" : position ? "GPS / localização do dispositivo" : "Toca em usar a minha localização"}</p>
                  </div>
                  {position && <span className="rounded-full bg-emerald-500/15 px-2 py-1 text-xs font-bold text-emerald-700">Localizado</span>}
                </div>
              </div>

              {geoError && <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900">{geoError}</div>}

              {position && (
                <>
                  <div className="flex items-center justify-between">
                    <div><p className="font-display text-xl font-black">Motoristas disponíveis</p><p className="text-xs text-muted-foreground">Escolhe o motorista que preferires.</p></div>
                    {nearby.isFetching && <Loader2 className="h-4 w-4 animate-spin text-primary"/>}
                  </div>
                  <div className="flex gap-3 overflow-x-auto pb-1">
                    {(nearby.data?.drivers ?? []).map((d: any) => (
                      <div key={d.id} className={"min-w-[180px] rounded-2xl border p-3 text-left transition " + (selectedDriver?.id === d.id ? "border-primary bg-primary/10" : "border-border bg-card")}>
                        <div className="flex items-center gap-3">
                          <div className="h-12 w-12 overflow-hidden rounded-full bg-secondary">{d.photoUrl ? <img src={d.photoUrl} alt="" className="h-full w-full object-cover"/> : <Bike className="m-3 h-6 w-6 text-muted-foreground"/>}</div>
                          <div className="min-w-0"><p className="truncate font-bold">{d.fullName}</p><p className="text-xs text-muted-foreground">★ {d.rating > 0 ? d.rating.toFixed(1) : "Novo"}</p></div>
                        </div>
                        <button type="button" onClick={() => setSelectedDriverId(d.id)} className="w-full text-left"><p className="mt-2 text-xs text-muted-foreground">{d.distanceKm} km · {d.tripsCount} viagens</p></button>
                        <ChatLauncher contextType="mototaxi" contextId={d.id} recipientId={d.id} recipientName={d.fullName} className="mt-2 w-full min-h-9 px-2 py-1 text-xs" />
                      </div>
                    ))}
                  </div>

                  {selectedDriver && (
                    <div className="rounded-2xl border border-border bg-card p-4">
                      <div className="flex items-center gap-3">
                        <div className="h-16 w-16 overflow-hidden rounded-xl bg-secondary">{selectedDriver.vehiclePhotoUrl ? <img src={selectedDriver.vehiclePhotoUrl} alt="" className="h-full w-full object-cover"/> : <Bike className="m-4 h-8 w-8 text-muted-foreground"/>}</div>
                        <div className="flex-1"><p className="font-display text-lg font-black">{selectedDriver.fullName}</p><p className="text-xs text-muted-foreground">{[selectedDriver.vehicle.make,selectedDriver.vehicle.model,selectedDriver.vehicle.color].filter(Boolean).join(" · ")}</p></div>
                        <div className="text-right"><p className="text-xs text-muted-foreground">Preço</p><p className="max-w-28 text-sm font-bold">Após indicar o destino</p></div>
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">A distância ao motorista é apenas uma referência. O preço da viagem é calculado ao indicar o destino, ou proposto pelo motorista se o local não aparecer no mapa.</p>
                    </div>
                  )}
                </>
              )}

              {!nearby.isLoading && position && (nearby.data?.drivers ?? []).length === 0 && (
                <div className="rounded-2xl border border-dashed border-border p-5 text-center"><Bike className="mx-auto h-7 w-7 text-muted-foreground"/><p className="mt-2 text-sm font-semibold">Ainda não há motoristas disponíveis.</p><p className="text-xs text-muted-foreground">Tenta atualizar a localização dentro de alguns minutos.</p></div>
              )}

              <Link to="/mototaxi" className={"flex min-h-14 w-full items-center justify-center rounded-2xl px-5 py-3 text-base font-black shadow-sm " + (selectedDriver && nearby.data?.serviceArea?.inside && profile.data.bi_status === "verificado" ? "bg-primary text-primary-foreground" : "pointer-events-none bg-secondary text-muted-foreground")}>
                {selectedDriver ? "Pedir transporte" : "Escolhe um motorista"}
              </Link>
            </div>
          </div>
        </section>

        <Link to="/mototaxi" onClick={() => { if (position && selectedDriver && profile.data?.bi_status === "verificado") sessionStorage.setItem("mototaxi-pending-selection-v1", JSON.stringify({ position, driverId: selectedDriver.id })); }} className={"inline-flex min-h-12 w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-bold " + (profile.data.bi_status === "verificado" ? "bg-primary text-primary-foreground" : "pointer-events-none bg-secondary text-muted-foreground")}>Abrir mapa e pedir transporte</Link>
      </>
    )}
  </Shell>;
}

function Shell({children}:{children:React.ReactNode}) {
  return <div className="min-h-screen bg-background"><SiteHeader/><main className="mx-auto max-w-3xl space-y-5 px-4 py-5">{children}</main><SiteFooter/></div>;
}
