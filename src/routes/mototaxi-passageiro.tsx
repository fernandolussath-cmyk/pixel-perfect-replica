import { createFileRoute, Link } from "@tanstack/react-router";
import { seoHead, SITE_URL, SITE_NAME, NOINDEX, getProductSeo, getSellerSeo } from "@/lib/seo";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useSession } from "@/hooks/use-session";
import { getMyPassengerProfile, listNearbyDrivers } from "@/lib/mototaxi.functions";
import { AlertTriangle, Bike, CheckCircle2, Loader2, MapPin, Navigation, ShieldCheck, Star, UserRound } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { ChatLauncher } from "@/components/chat";
import { lazy, Suspense, useState } from "react";

const MototaxiMap = lazy(() => import("@/components/mototaxi-map"));

export const Route = createFileRoute("/mototaxi-passageiro")({
  head: () => ({ meta: [{ title: "Área do Passageiro — Bazar do Bié Mototáxi" }, NOINDEX] }),

  component: PassengerArea,
});

function PassengerArea() {
  const { user, loading } = useSession();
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
  const nearby = useQuery({
    queryKey: ["mototaxi-passenger-area-nearby", position?.lat, position?.lng],
    enabled: !!position,
    queryFn: () => runNearby({ data: position! }),
  });
  const [selectedDriverId, setSelectedDriverId] = useState<string | null>(null);
  const selectedDriver = (nearby.data?.drivers ?? []).find((d: any) => d.id === selectedDriverId) ?? nearby.data?.drivers?.[0] ?? null;
  const estimatedFare = selectedDriver ? Math.max(100, Math.ceil(selectedDriver.distanceKm * 500 / 100) * 100) : 0;

  async function locate() {
    setGeoBusy(true);
    setGeoError(null);

    if ("geolocation" in navigator) {
      const success = (p: GeolocationPosition, source: "gps" | "network") => {
        setPosition({ lat: p.coords.latitude, lng: p.coords.longitude });
        setGeoSource(source);
        setGeoBusy(false);
      };

      const networkFallback = async () => {
        try {
          const response = await fetch("https://ipapi.co/json/", { headers: { Accept: "application/json" } });
          if (!response.ok) throw new Error("IP location failed");
          const data = await response.json() as { latitude?: number; longitude?: number };
          if (typeof data.latitude === "number" && typeof data.longitude === "number") {
            setPosition({ lat: data.latitude, lng: data.longitude });
            setGeoSource("network");
            setGeoBusy(false);
            setGeoError("Usámos uma localização aproximada pela internet porque o GPS não respondeu. Para uma posição exata, ativa o GPS.");
            return;
          }
          throw new Error("No coordinates");
        } catch {
          setGeoBusy(false);
          setGeoError("Não foi possível obter a localização. Ativa o GPS/localização do telemóvel e verifica a permissão deste site.");
        }
      };

      navigator.geolocation.getCurrentPosition(
        p => success(p, "gps"),
        err => {
          if (err.code === err.PERMISSION_DENIED) {
            networkFallback();
          } else {
            navigator.geolocation.getCurrentPosition(
              p => success(p, "network"),
              () => networkFallback(),
              { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 },
            );
          }
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
      );
      return;
    }

    try {
      const response = await fetch("https://ipapi.co/json/", { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("IP location failed");
      const data = await response.json() as { latitude?: number; longitude?: number };
      if (typeof data.latitude !== "number" || typeof data.longitude !== "number") throw new Error("No coordinates");
      setPosition({ lat: data.latitude, lng: data.longitude });
      setGeoSource("network");
      setGeoBusy(false);
      setGeoError("O navegador não suporta GPS. Mostramos uma localização aproximada pela internet.");
    } catch {
      setGeoBusy(false);
      setGeoError("O navegador não suporta localização e não foi possível obter uma posição aproximada.");
    }
  }

  if (loading) return <Shell><Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" /></Shell>;
  if (!user) return <Shell><div className="rounded-2xl border border-border bg-card p-6 text-center"><UserRound className="mx-auto h-10 w-10 text-primary"/><h1 className="mt-3 font-display text-2xl font-black">Área do Passageiro</h1><p className="mt-2 text-sm text-muted-foreground">Entra na tua conta para consultar o teu cadastro e procurar motoqueiros.</p><Link to="/auth" className="mt-4 inline-flex rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground">Entrar</Link></div></Shell>;

  if (profile.isLoading) return <Shell><Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" /></Shell>;

  return <Shell>
    <div className="flex items-center gap-2"><Bike className="h-6 w-6 text-primary"/><div><p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Mototáxi</p><h1 className="font-display text-2xl font-black">Área do Passageiro</h1></div></div>

    {!profile.data ? (
      <div className="space-y-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5">
        <h2 className="font-display text-xl font-black">Completa o teu cadastro</h2>
        <p className="text-sm">Para utilizar o Mototáxi, o perfil precisa de nome, telefone, BI e fotografia.</p>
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
            {profile.data.bi_status === "rejeitado" ? "O BI foi rejeitado pelo administrador. Atualiza o cadastro para corrigir os dados." : "O cadastro foi recebido. O administrador precisa verificar o BI antes de poderes procurar e pedir um motoqueiro."}
          </div>}
        </section>

        <section className="space-y-4">
          <div className="overflow-hidden rounded-[28px] border border-border bg-card shadow-sm">
            <div className="relative h-[360px] bg-secondary sm:h-[430px]">
              {position ? (
                <Suspense fallback={<div className="grid h-full place-items-center"><Loader2 className="h-8 w-8 animate-spin text-primary"/></div>}>
                  <MototaxiMap
                    apiKey={import.meta.env["VITE_LOVABLE_CONNECTOR_GOOGLE_MAPS_BROWSER_KEY"] as string | undefined}
                    center={position}
                    passenger={position}
                    drivers={(nearby.data?.drivers ?? []).map((d: any) => ({ id: d.id, lat: d.lat, lng: d.lng, fullName: d.fullName }))}
                    selectedDriverId={selectedDriverId}
                    onSelectDriver={id => setSelectedDriverId(id)}
                  />
                </Suspense>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                  <div className="grid h-16 w-16 place-items-center rounded-full bg-primary/10"><Navigation className="h-8 w-8 text-primary"/></div>
                  <p className="font-display text-xl font-black">Descobre a tua localização</p>
                  <p className="max-w-sm text-sm text-muted-foreground">Ativa a localização para vermos o mapa e os motoqueiros próximos.</p>
                  <button onClick={locate} disabled={geoBusy} className="rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">{geoBusy ? "A localizar…" : "Usar a minha localização"}</button>
                </div>
              )}
              <div className="pointer-events-none absolute inset-x-0 top-0 p-4">
                <div className="max-w-xs rounded-2xl bg-background/95 p-4 shadow-lg backdrop-blur">
                  <p className="text-xs font-black uppercase tracking-[0.16em] text-primary">Mototáxi Bazar do Bié</p>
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
                    <p className="truncate text-xs text-muted-foreground">{geoSource === "network" ? "Localização aproximada pela internet" : position ? "GPS / localização do dispositivo" : "Toca em usar a minha localização"}</p>
                  </div>
                  {position && <span className="rounded-full bg-emerald-500/15 px-2 py-1 text-xs font-bold text-emerald-700">Localizado</span>}
                </div>
              </div>

              {geoError && <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-900">{geoError}</div>}

              {position && nearby.data?.serviceArea && !nearby.data.serviceArea.inside && (
                <div className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"/>
                  <div><p className="font-bold">Estás fora do raio de atendimento</p><p className="mt-1 text-sm text-muted-foreground">A localização foi obtida, mas o Mototáxi Bazar do Bié funciona apenas no Cuito.</p></div>
                </div>
              )}

              {position && nearby.data?.serviceArea?.inside && (
                <>
                  <div className="flex items-center justify-between">
                    <div><p className="font-display text-xl font-black">Motoqueiros disponíveis</p><p className="text-xs text-muted-foreground">Escolhe o motoqueiro que preferires.</p></div>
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
                        <div className="text-right"><p className="text-xs text-muted-foreground">Estimativa</p><p className="text-xl font-black">{estimatedFare.toLocaleString("pt-AO")} Kz</p></div>
                      </div>
                      <p className="mt-2 text-xs text-muted-foreground">Estimativa baseada na distância até ao motoqueiro (500 Kz/km). O valor final pode variar conforme o percurso.</p>
                    </div>
                  )}
                </>
              )}

              {!nearby.isLoading && position && nearby.data?.serviceArea?.inside && (nearby.data?.drivers ?? []).length === 0 && (
                <div className="rounded-2xl border border-dashed border-border p-5 text-center"><Bike className="mx-auto h-7 w-7 text-muted-foreground"/><p className="mt-2 text-sm font-semibold">Ainda não há motoqueiros disponíveis.</p><p className="text-xs text-muted-foreground">Tenta atualizar a localização dentro de alguns minutos.</p></div>
              )}

              <Link to="/mototaxi" className={"flex min-h-14 w-full items-center justify-center rounded-2xl px-5 py-3 text-base font-black shadow-sm " + (selectedDriver && nearby.data?.serviceArea?.inside && profile.data.bi_status === "verificado" ? "bg-primary text-primary-foreground" : "pointer-events-none bg-secondary text-muted-foreground")}>
                {selectedDriver ? "Pedir mototáxi" : "Escolhe um motoqueiro"}
              </Link>
            </div>
          </div>
        </section>

        <Link to="/mototaxi" className={"inline-flex min-h-12 w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-bold " + (profile.data.bi_status === "verificado" ? "bg-primary text-primary-foreground" : "pointer-events-none bg-secondary text-muted-foreground")}>Abrir mapa e pedir mototáxi</Link>
      </>
    )}
  </Shell>;
}

function Shell({children}:{children:React.ReactNode}) {
  return <div className="min-h-screen bg-background"><SiteHeader/><main className="mx-auto max-w-3xl space-y-5 px-4 py-5">{children}</main><SiteFooter/></div>;
}
