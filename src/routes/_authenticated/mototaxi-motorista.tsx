import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent } from "react";
import { Bike, Camera, Loader2, MapPin, Phone, Star } from "lucide-react";
import { toast } from "sonner";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { ChatInbox } from "@/components/chat";
import { useSession } from "@/hooks/use-session";
import { supabase } from "@/integrations/supabase/client";
import {
  getMyDriverProfile,
  listDriverRequests,
  respondToRideRequest,
  advanceMototaxiRide,
  saveMyDriverProfile,
  setDriverAvailability,
  updateDriverLocation,
} from "@/lib/mototaxi.functions";

export const Route = createFileRoute("/_authenticated/mototaxi-motorista")({
  head: () => ({
    meta: [
      { title: "Painel do Motoqueiro — Bazar do Bié" },
      { name: "description", content: "Painel do motoqueiro do Bazar do Bié: disponibilidade, localização e pedidos de viagem." },
      { property: "og:title", content: "Painel do Motoqueiro — Bazar do Bié" },
      { property: "og:description", content: "Fica disponível e recebe pedidos de viagem no Cuito." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MototaxiDriverPage,
});

type DriverProfile = {
  id: string;
  full_name: string;
  phone: string;
  bi_number: string | null;
  vehicle_make: string;
  vehicle_model: string;
  vehicle_color: string;
  vehicle_plate: string;
  photo_path: string | null;
  vehicle_photo_path: string | null;
  accepted_payment_methods: string[] | null;
  municipality: string;
  rating: number;
  trips_count: number;
  approval_status: "pendente" | "em_analise" | "aprovado" | "rejeitado" | "suspenso";
  is_available: boolean;
  lat: number | null;
  lng: number | null;
  location_updated_at: string | null;
};

const APPROVAL_LABEL: Record<string, string> = {
  pendente: "Pendente — a aguardar análise do administrador",
  em_analise: "Em análise pelos documentos/condução",
  aprovado: "Aprovado — podes receber pedidos",
  rejeitado: "Rejeitado — contacta o administrador",
  suspenso: "Suspenso — contacta o administrador",
};

function MototaxiDriverPage() {
  const { user, loading } = useSession();
  const qc = useQueryClient();
  const runGetProfile = useServerFn(getMyDriverProfile);
  const runSaveProfile = useServerFn(saveMyDriverProfile);
  const runAvailability = useServerFn(setDriverAvailability);
  const runLocation = useServerFn(updateDriverLocation);
  const runListRequests = useServerFn(listDriverRequests);
  const runRespond = useServerFn(respondToRideRequest);
  const runAdvance = useServerFn(advanceMototaxiRide);

  const [saving, setSaving] = useState(false);
  const [acceptedPaymentMethods, setAcceptedPaymentMethods] = useState<string[]>(["Dinheiro"]);
  const paymentOptions = ["Dinheiro", "Multicaixa Express", "Transferência bancária", "TPA"];
  const [form, setForm] = useState({
    fullName: "",
    phone: "",
    municipality: "Cuito",
    vehicleMake: "",
    vehicleModel: "",
    vehicleColor: "",
    vehiclePlate: "",
    biNumber: "",
  });
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [vehiclePhoto, setVehiclePhoto] = useState<File | null>(null);
  const [vehiclePhotoPreview, setVehiclePhotoPreview] = useState("");
  const [editingProfile, setEditingProfile] = useState(false);

  const profileQuery = useQuery({
    queryKey: ["mototaxi-profile", user?.id],
    enabled: !!user,
    queryFn: async () => (await runGetProfile()) as DriverProfile | null,
  });
  const profile = profileQuery.data ?? null;
  const approved = profile?.approval_status === "aprovado";
  const available = !!profile?.is_available;

  const requests = useQuery({
    queryKey: ["mototaxi-driver-requests"],
    enabled: approved,
    refetchInterval: 5000,
    queryFn: async () => (await runListRequests()).requests,
  });

  // Enquanto disponível, atualiza a localização a cada 15 segundos.
  useEffect(() => {
    if (!approved || !available) return;
    const send = () => {
      navigator.geolocation?.getCurrentPosition(
        (pos) => {
          runLocation({ data: { lat: pos.coords.latitude, lng: pos.coords.longitude } }).catch(() => {});
        },
        () => {},
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
      );
    };
    send();
    const timer = window.setInterval(send, 15000);
    return () => window.clearInterval(timer);
  }, [approved, available, runLocation]);

  const activeRide = (requests.data ?? []).some((r: any) => ["aceite", "a_caminho", "chegou_passageiro", "em_viagem"].includes(r.status));

  async function submitProfile(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const normalizedBi = form.biNumber.trim().replace(/[^A-Za-z0-9]/g, "").toUpperCase();
      if (acceptedPaymentMethods.length === 0) throw new Error("Seleciona pelo menos uma forma de pagamento.");
      if (!/^[A-Z0-9]{14}$/.test(normalizedBi)) throw new Error("O número do BI deve conter exatamente 14 caracteres.");
      if (!profile?.photo_path && !photo) throw new Error("A fotografia tipo passe é obrigatória.");
      if (!profile?.vehicle_photo_path && !vehiclePhoto) throw new Error("A fotografia da motorizada é obrigatória.");
      if (photo && photo.size > 5 * 1024 * 1024) throw new Error("A fotografia de perfil deve ter no máximo 5 MB.");
      if (vehiclePhoto && vehiclePhoto.size > 5 * 1024 * 1024) throw new Error("A fotografia da motorizada deve ter no máximo 5 MB.");

      let photoPath = profile?.photo_path ?? null;
      let vehiclePhotoPath = profile?.vehicle_photo_path ?? null;
      if (photo) {
        const ext = photo.name.split(".").pop()?.toLowerCase() || "jpg";
        photoPath = `${user!.id}/motorista-${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await supabase.storage.from("mototaxi-public-photos").upload(photoPath, photo, { upsert: false, contentType: photo.type, cacheControl: "3600" });
        if (uploadError) throw new Error("Não foi possível guardar a fotografia de perfil: " + uploadError.message);
      }
      if (vehiclePhoto) {
        const vehicleExt = vehiclePhoto.name.split(".").pop()?.toLowerCase() || "jpg";
        vehiclePhotoPath = `${user!.id}/motorizada-${crypto.randomUUID()}.${vehicleExt}`;
        const { error: vehicleUploadError } = await supabase.storage.from("mototaxi-public-photos").upload(vehiclePhotoPath, vehiclePhoto, { upsert: false, contentType: vehiclePhoto.type, cacheControl: "3600" });
        if (vehicleUploadError) throw new Error("Não foi possível guardar a fotografia da motorizada: " + vehicleUploadError.message);
      }

      await runSaveProfile({ data: { ...form, biNumber: normalizedBi, photoPath, vehiclePhotoPath, acceptedPaymentMethods } });
      await qc.invalidateQueries({ queryKey: ["mototaxi-profile", user?.id] });
      setEditingProfile(false);
      setPhoto(null);
      setVehiclePhoto(null);
      toast.success("Perfil guardado. Aguarda a aprovação do administrador.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível guardar o perfil.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleAvailability(next: boolean) {
    try {
      await runAvailability({ data: { available: next } });
      await qc.invalidateQueries({ queryKey: ["mototaxi-profile", user?.id] });
      toast.success(next ? "Estás disponível para receber pedidos." : "Ficaste indisponível.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível alterar a disponibilidade.");
    }
  }

  async function respond(requestId: string, accept: boolean) {
    try {
      await runRespond({ data: { requestId, accept } });
      await qc.invalidateQueries({ queryKey: ["mototaxi-driver-requests"] });
      await qc.invalidateQueries({ queryKey: ["mototaxi-profile", user?.id] });
      toast.success(accept ? "Pedido aceite! Os novos pedidos ficam bloqueados durante esta viagem." : "Pedido recusado.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível responder ao pedido.");
      await qc.invalidateQueries({ queryKey: ["mototaxi-driver-requests"] });
    }
  }

  async function advance(requestId: string, nextStatus: "a_caminho" | "chegou_passageiro" | "em_viagem" | "concluida") {
    try {
      await runAdvance({ data: { requestId, nextStatus } });
      await qc.invalidateQueries({ queryKey: ["mototaxi-driver-requests"] });
      await qc.invalidateQueries({ queryKey: ["mototaxi-profile", user?.id] });
      toast.success(({ a_caminho: "Estado registado: a caminho do passageiro.", chegou_passageiro: "Chegada ao passageiro registada.", em_viagem: "Início da viagem registado.", concluida: "Viagem concluída e registada." } as Record<string,string>)[nextStatus]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível atualizar a viagem.");
      await qc.invalidateQueries({ queryKey: ["mototaxi-driver-requests"] });
    }
  }

  if (loading) return <Shell><Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" /></Shell>;
  if (!user) return <Shell><p className="text-center text-sm">Entra na tua conta para abrir o painel do motoqueiro.</p></Shell>;

  return (
    <Shell>
      <ChatInbox />
      <div className="flex items-center gap-2">
        <Bike className="h-6 w-6 text-primary" />
        <h1 className="font-display text-2xl font-black">Painel do Motoqueiro</h1>
        <span className="ml-auto rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-bold text-primary">Cuito e Cunhinga</span>
      </div>

      {profileQuery.isLoading && <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />}

      {!profileQuery.isLoading && (!profile || editingProfile) && (
        <form onSubmit={submitProfile} className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <p className="font-display text-lg font-black">Registo de motoqueiro</p>
          <p className="text-sm text-muted-foreground">Preenche os teus dados. O administrador analisa e aprova a tua conta antes de receives pedidos.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-sm font-semibold">Nome completo<input required minLength={2} maxLength={120} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" /></label>
            <label className="block space-y-1 text-sm font-semibold">Telefone<input required minLength={6} maxLength={40} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" placeholder="+244 923 000 000" /></label>
            <label className="block space-y-1 text-sm font-semibold">Número do BI<input required minLength={14} maxLength={14} value={form.biNumber} onChange={(e) => setForm({ ...form, biNumber: e.target.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 14) })} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm uppercase" placeholder="14 caracteres" /></label>
            <label className="block space-y-1 text-sm font-semibold">Município de operação
              <select required value={form.municipality} onChange={(e) => setForm({ ...form, municipality: e.target.value })} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm">
                <option value="Cuito">Cuito</option>
                <option value="Cunhinga">Cunhinga</option>
              </select>
            </label>
            <label className="block space-y-1 text-sm font-semibold">Marca da moto<input maxLength={60} value={form.vehicleMake} onChange={(e) => setForm({ ...form, vehicleMake: e.target.value })} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" placeholder="Ex.: Honda" /></label>
            <label className="block space-y-1 text-sm font-semibold">Modelo<input maxLength={60} value={form.vehicleModel} onChange={(e) => setForm({ ...form, vehicleModel: e.target.value })} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" /></label>
            <label className="block space-y-1 text-sm font-semibold">Cor<input maxLength={60} value={form.vehicleColor} onChange={(e) => setForm({ ...form, vehicleColor: e.target.value })} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" /></label>
            <label className="block space-y-1 text-sm font-semibold">Matrícula<input maxLength={20} value={form.vehiclePlate} onChange={(e) => setForm({ ...form, vehiclePlate: e.target.value })} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" /></label>
          </div>
          <fieldset className="space-y-2 rounded-xl border border-border p-3">
            <legend className="px-1 text-sm font-bold">Formas de pagamento que aceitas</legend>
            <p className="text-xs text-muted-foreground">Seleciona pelo menos uma forma para os passageiros saberem como podem pagar.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {paymentOptions.map((method) => <label key={method} className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm">
                <input type="checkbox" checked={acceptedPaymentMethods.includes(method)} onChange={(e) => setAcceptedPaymentMethods((old) => e.target.checked ? [...old, method] : old.filter((item) => item !== method))} />
                {method}
              </label>)}
            </div>
            {acceptedPaymentMethods.length === 0 && <p className="text-xs font-semibold text-destructive">Seleciona pelo menos uma forma de pagamento.</p>}
          </fieldset>
          <label className="block space-y-2 text-sm font-semibold">
            Fotografia tipo passe
            <div className="flex items-center gap-3">
              <div className="grid h-20 w-20 place-items-center overflow-hidden rounded-2xl border border-border bg-secondary">
                {photoPreview ? <img src={photoPreview} alt="Pré-visualização" className="h-full w-full object-cover" /> : <Camera className="h-7 w-7 text-muted-foreground" />}
              </div>
              <div>
                <input type="file" accept="image/*" capture="user" className="hidden" id="driver-photo" onChange={(e) => { const file=e.target.files?.[0]; if(!file) return; setPhoto(file); setPhotoPreview(URL.createObjectURL(file)); }} />
                <label htmlFor="driver-photo" className="inline-flex cursor-pointer rounded-xl border border-border bg-background px-3 py-2 text-sm font-bold">Escolher fotografia</label>
                <p className="mt-1 text-xs text-muted-foreground">Até 5 MB.</p>
              </div>
            </div>
          </label>
          <label className="block space-y-2 text-sm font-semibold">
            Fotografia da motorizada
            <div className="flex items-center gap-3">
              <div className="grid h-20 w-28 place-items-center overflow-hidden rounded-2xl border border-border bg-secondary">
                {vehiclePhotoPreview ? <img src={vehiclePhotoPreview} alt="Pré-visualização da motorizada" className="h-full w-full object-cover" /> : <Bike className="h-7 w-7 text-muted-foreground" />}
              </div>
              <div>
                <input type="file" accept="image/*" capture="environment" className="hidden" id="vehicle-photo" onChange={(e) => { const file=e.target.files?.[0]; if(!file) return; setVehiclePhoto(file); setVehiclePhotoPreview(URL.createObjectURL(file)); }} />
                <label htmlFor="vehicle-photo" className="inline-flex cursor-pointer rounded-xl border border-border bg-background px-3 py-2 text-sm font-bold">Fotografar / escolher</label>
                <p className="mt-1 text-xs text-muted-foreground">Mostra claramente a motorizada. Até 5 MB.</p>
              </div>
            </div>
          </label>
          {editingProfile && <button type="button" onClick={() => { setEditingProfile(false); setPhoto(null); setVehiclePhoto(null); }} className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-border px-4 py-3 text-sm font-semibold">Cancelar</button>}
          <button disabled={saving} className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">
            {saving ? "A guardar…" : "Guardar perfil"}
          </button>
        </form>
      )}

      {profile && !editingProfile && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-bold">{profile.full_name}</p>
              <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${approved ? "bg-emerald-500/15 text-emerald-500" : "bg-secondary text-secondary-foreground"}`}>
                {profile.approval_status}
              </span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{APPROVAL_LABEL[profile.approval_status]}</p>
            <p className="mt-2 text-sm"><b>Pagamentos aceites:</b> {(profile.accepted_payment_methods?.length ? profile.accepted_payment_methods : ["Dinheiro"]).join(" · ")}</p>
            {(profile.photo_path || profile.vehicle_photo_path) && (
              <div className="mt-3 grid grid-cols-2 gap-3">
                {profile.photo_path && <img src={import.meta.env["VITE_SUPABASE_URL"] + "/storage/v1/object/public/mototaxi-public-photos/" + profile.photo_path} alt="Foto de perfil" className="h-32 w-full rounded-xl object-cover" />}
                {profile.vehicle_photo_path && <img src={import.meta.env["VITE_SUPABASE_URL"] + "/storage/v1/object/public/mototaxi-public-photos/" + profile.vehicle_photo_path} alt="Foto da motorizada" className="h-32 w-full rounded-xl object-cover" />}
              </div>
            )}
            <p className="mt-2 flex items-center gap-3 text-sm">
              <span className="flex items-center gap-1"><Star className="h-4 w-4 text-primary" /> {profile.rating > 0 ? profile.rating.toFixed(1) : "Novo"}</span>
              <span>{profile.trips_count} viagens</span>
              <span>{[profile.vehicle_make, profile.vehicle_model, profile.vehicle_color, profile.vehicle_plate].filter(Boolean).join(" · ")}</span>
            </p>
            {!approved && (
              <button
                onClick={() => {
                  setForm({
                    fullName: profile.full_name,
                    phone: profile.phone,
                    municipality: profile.municipality,
                    vehicleMake: profile.vehicle_make,
                    vehicleModel: profile.vehicle_model,
                    vehicleColor: profile.vehicle_color,
                    vehiclePlate: profile.vehicle_plate,
                    biNumber: profile.bi_number ?? "",
                  });
                  setAcceptedPaymentMethods(profile.accepted_payment_methods?.length ? profile.accepted_payment_methods : ["Dinheiro"]);
                  setPhotoPreview(profile.photo_path ? import.meta.env["VITE_SUPABASE_URL"] + "/storage/v1/object/public/mototaxi-public-photos/" + profile.photo_path : "");
                  setVehiclePhotoPreview(profile.vehicle_photo_path ? import.meta.env["VITE_SUPABASE_URL"] + "/storage/v1/object/public/mototaxi-public-photos/" + profile.vehicle_photo_path : "");
                  setEditingProfile(true);
                }}
                className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-border px-4 py-3 text-sm font-bold"
              >
                Atualizar dados e fotografias
              </button>
            )}
            {approved && activeRide && (
              <p className="mt-3 rounded-xl border border-primary/30 bg-primary/10 p-3 text-sm font-semibold">Tens uma viagem ativa. Não receberás novos pedidos até concluíres a viagem.</p>
            )}
            {approved && !activeRide && (
              <button
                onClick={() => toggleAvailability(!available)}
                className={`mt-3 inline-flex min-h-12 w-full items-center justify-center rounded-xl px-4 py-3 text-sm font-bold ${available ? "border border-border text-foreground" : "bg-emerald-600 text-white"}`}
              >
                {available ? "Ficar indisponível" : "Ficar disponível para pedidos"}
              </button>
            )}
            {available && (
              <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                <MapPin className="h-3.5 w-3.5" /> Localização a ser atualizada automaticamente enquanto estiveres disponível.
              </p>
            )}
          </div>

          {approved && (available || activeRide) && (
            <div className="space-y-3">
              <h2 className="font-display text-lg font-black">Pedidos de viagem</h2>
              {requests.isLoading && <Loader2 className="h-6 w-6 animate-spin text-primary" />}
              {requests.data && requests.data.length === 0 && (
                <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
                  Sem pedidos neste momento. Mantém-te disponível — os pedidos aparecem aqui automaticamente.
                </p>
              )}
              {requests.data?.map((r) => (
                <div key={r.id} className="space-y-2 rounded-2xl border border-primary/30 bg-card p-4">
                  <p className="font-bold">{r.passenger_name}</p>
                  <p className="flex items-center gap-1 text-sm"><Phone className="h-3.5 w-3.5" /> {r.passenger_phone}</p>
                  <p className="text-sm text-muted-foreground">Ponto de encontro: {r.pickup_description || "ver no mapa"}</p>
                  {r.destination_description && <p className="text-sm text-muted-foreground">Destino: {r.destination_description}</p>}
                  <a
                    href={`https://www.google.com/maps?q=${r.pickup_lat},${r.pickup_lng}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary"
                  >
                    <MapPin className="h-3.5 w-3.5" /> Ver origem no Google Maps
                  </a>
                  {r.status === "pendente" ? (
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button onClick={() => respond(r.id, true)} className="min-h-11 rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground">Aceitar</button>
                      <button onClick={() => respond(r.id, false)} className="min-h-11 rounded-xl border border-border px-3 py-2 text-sm font-semibold">Recusar</button>
                    </div>
                  ) : (
                    <div className="space-y-2 pt-2">
                      <div className="rounded-xl bg-primary/5 p-3 text-sm">
                        <p className="font-bold">{({ aceite: "Viagem aceite", a_caminho: "A caminho do passageiro", chegou_passageiro: "Chegaste ao passageiro", em_viagem: "Viagem em andamento" } as Record<string,string>)[r.status] ?? r.status}</p>
                        {r.estimated_distance_m != null && <p className="mt-1 text-muted-foreground">Distância estimada: {(r.estimated_distance_m / 1000).toLocaleString("pt-AO", { maximumFractionDigits: 1 })} km</p>}
                        {r.fare_estimate_kz != null && <p className="text-lg font-black">{r.fare_estimate_kz.toLocaleString("pt-AO")} Kz (estimativa)</p>}
                        {Array.isArray(r.trip_events) && <div className="mt-2 space-y-1">{(r.trip_events as Array<{label?:string;at?:string}>).map((event, i) => <p key={i} className="text-xs text-muted-foreground">✓ {event.label} {event.at ? "· " + new Date(event.at).toLocaleString("pt-AO") : ""}</p>)}</div>}
                      </div>
                      {r.status === "aceite" && <button onClick={() => advance(r.id, "a_caminho")} className="min-h-11 w-full rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground">Estou a caminho do passageiro</button>}
                      {r.status === "a_caminho" && <button onClick={() => advance(r.id, "chegou_passageiro")} className="min-h-11 w-full rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground">Cheguei ao passageiro</button>}
                      {r.status === "chegou_passageiro" && <button onClick={() => advance(r.id, "em_viagem")} className="min-h-11 w-full rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground">Iniciar viagem</button>}
                      {r.status === "em_viagem" && <button onClick={() => advance(r.id, "concluida")} className="min-h-11 w-full rounded-xl bg-emerald-600 px-3 py-2 text-sm font-bold text-white">Cheguei ao destino — concluir</button>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-5">{children}</main>
      <SiteFooter />
    </div>
  );
}
