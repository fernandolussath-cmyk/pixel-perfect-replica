import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useSession } from "@/hooks/use-session";
import { getMyPassengerProfile, listNearbyDrivers } from "@/lib/mototaxi.functions";
import { AlertTriangle, Bike, CheckCircle2, Loader2, MapPin, ShieldCheck, Star, UserRound } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { useState } from "react";

export const Route = createFileRoute("/mototaxi-passageiro")({
  head: () => ({ meta: [{ title: "Área do Passageiro — Bazar do Bié Mototáxi" }] }),
  component: PassengerArea,
});

function PassengerArea() {
  const { user, loading } = useSession();
  const runProfile = useServerFn(getMyPassengerProfile);
  const runNearby = useServerFn(listNearbyDrivers);
  const [position, setPosition] = useState<{lat:number;lng:number} | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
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

  function locate() {
    if (!navigator.geolocation) return;
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      p => { setPosition({lat:p.coords.latitude,lng:p.coords.longitude}); setGeoBusy(false); },
      err => {
        if (err.code === err.PERMISSION_DENIED) {
          window.alert("A localização foi bloqueada. Permite a localização para este site nas definições do navegador/telemóvel e tenta novamente.");
        } else {
          window.alert("Não foi possível obter a localização. Ativa o GPS/localização e tenta novamente.");
        }
        setGeoBusy(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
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

        <section className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="font-display text-xl font-black">Motoqueiros perto de mim</h2><p className="text-sm text-muted-foreground">Permite a localização onde quer que estejas. Depois verificamos se estás dentro da área de atendimento do Cuito.</p></div><button onClick={locate} disabled={geoBusy} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50">{geoBusy ? "A localizar…" : "Obter a minha localização"}</button></div>
          {!position && <div className="rounded-2xl border border-dashed border-border p-6 text-center"><MapPin className="mx-auto h-8 w-8 text-primary"/><p className="mt-2 text-sm text-muted-foreground">Ativa a localização para carregar os motoqueiros próximos.</p></div>}
          {nearby.isLoading && <Loader2 className="mx-auto h-7 w-7 animate-spin text-primary"/>}
          {position && nearby.data?.serviceArea && !nearby.data.serviceArea.inside && <div className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"/><div><p className="font-bold">Estás fora da área de atendimento</p><p className="mt-1 text-sm text-muted-foreground">A tua localização foi obtida corretamente. O Mototáxi Bazar do Bié está disponível apenas no município do Cuito, num raio de {nearby.data.serviceArea.radiusKm} km.</p><p className="mt-1 text-xs text-muted-foreground">Distância aproximada ao centro do Cuito: {nearby.data.serviceArea.distanceFromCenterKm} km.</p></div></div>}
          {position && nearby.data?.serviceArea?.inside && <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-sm"><CheckCircle2 className="h-4 w-4 text-emerald-600"/><span>Estás dentro da área de atendimento do Cuito.</span></div>}
          <div className="grid gap-3 sm:grid-cols-2">
            {(nearby.data?.drivers ?? []).map((d:any) => <Link key={d.id} to="/mototaxi" className="rounded-2xl border border-border bg-card p-4 transition hover:border-primary/50">
              <div className="flex gap-3">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-secondary">{d.photoUrl ? <img src={d.photoUrl} alt={d.fullName} className="h-full w-full object-cover"/> : <Bike className="m-4 h-8 w-8 text-muted-foreground"/>}</div>
                <div className="min-w-0 flex-1"><p className="truncate font-bold">{d.fullName}</p><p className="text-xs text-muted-foreground">{[d.vehicle.make,d.vehicle.model,d.vehicle.color].filter(Boolean).join(" · ")}</p><p className="mt-1 flex items-center gap-1 text-xs font-semibold"><Star className="h-3.5 w-3.5 text-primary"/>{d.rating > 0 ? d.rating.toFixed(1) : "Novo"} · {d.distanceKm} km</p></div>
              </div>
            </Link>)}
          </div>
          {position && !nearby.isLoading && nearby.data?.serviceArea?.inside && (nearby.data?.drivers ?? []).length === 0 && <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">Não há motoqueiros disponíveis dentro da área de procura neste momento.</p>}
        </section>

        <Link to="/mototaxi" className={"inline-flex min-h-12 w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-bold " + (profile.data.bi_status === "verificado" ? "bg-primary text-primary-foreground" : "pointer-events-none bg-secondary text-muted-foreground")}>Abrir mapa e pedir mototáxi</Link>
      </>
    )}
  </Shell>;
}

function Shell({children}:{children:React.ReactNode}) {
  return <div className="min-h-screen bg-background"><SiteHeader/><main className="mx-auto max-w-3xl space-y-5 px-4 py-5">{children}</main><SiteFooter/></div>;
}
