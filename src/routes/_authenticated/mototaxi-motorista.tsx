import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Bike, CarFront, Camera, CameraOff, ScanLine, UserRound, CheckCircle2, FileUp, Loader2, MapPin, Phone, ShieldCheck, Star, Wallet, ClipboardList, MessageCircle, History } from "lucide-react";
import { toast } from "sonner";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { ChatInbox } from "@/components/chat";
import { useSession } from "@/hooks/use-session";
import { supabase } from "@/integrations/supabase/client";
import { useMunicipalities } from "@/lib/queries";
import { ProvinceMunicipalitySelect } from "@/components/ProvinceMunicipalitySelect";
import {
  getMyDriverProfile,
  listDriverRequests,
  respondToRideRequest,
  proposeMototaxiFare,
  advanceMototaxiRide,
  saveMyDriverProfile,
  setDriverAvailability,
  listMyMototaxiReports,
  submitMototaxiCommissionPayment,
  createDriverInitiatedRideRequest,
  listMyMototaxiHistory,
} from "@/lib/mototaxi.functions";
import { verifySafetyCard } from "@/lib/safety-card.functions";
import { publishDriverLiveLocation } from "@/lib/transport-live";

export const Route = createFileRoute("/_authenticated/mototaxi-motorista")({
  head: () => ({
    meta: [
      { title: "Painel de Motorista — Bazar do Bié Transportes" },
      { name: "description", content: "Painel do motorista do Bazar do Bié Transportes: disponibilidade, localização, pedidos de viagem e propostas de preço." },
      { property: "og:title", content: "Painel de Motorista — Bazar do Bié Transportes" },
      { property: "og:description", content: "Fica disponível e recebe pedidos de viagem em Angola." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MototaxiDriverPage,
});

type DriverSection = "requests" | "messages" | "profile" | "history" | "payments" | "tools";
type DriverHistoryFilter = "todas" | "concluida" | "cancelado" | "recusado" | "expirado" | "ativas" | "pendente" | "aguarda_proposta" | "proposta_enviada";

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
  license_photo_path?: string | null;
  bi_front_photo_path?: string | null;
  bi_back_photo_path?: string | null;
  vehicle_type: "moto" | "carro";
  accepted_payment_methods: string[] | null;
  province: string;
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

type DriverQrScanResult = {
  status: string;
  category: string;
  name: string;
  public_code: string;
};
type DriverQrDetector = { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> };
type DriverQrDetectorConstructor = new (options?: { formats?: string[] }) => DriverQrDetector;

function DriverQrRideRegistration() {
  const verify = useServerFn(verifySafetyCard);
  const createRide = useServerFn(createDriverInitiatedRideRequest);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [passenger, setPassenger] = useState<DriverQrScanResult | null>(null);
  const [token, setToken] = useState("");
  const [destination, setDestination] = useState("");
  const [fare, setFare] = useState("");
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ requestId: string; passengerName: string; fareKz: number } | null>(null);

  function stopCamera() {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  }
  useEffect(() => () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    streamRef.current?.getTracks().forEach(track => track.stop());
  }, []);

  async function acceptQr(raw: string) {
    let parsed: URL;
    try { parsed = new URL(raw); } catch { setMessage("O QR não contém um cartão Bazar Seguro válido."); return; }
    const match = parsed.pathname.match(/^\/bazar-seguro\/verificar\/([a-f0-9]{64})$/);
    if (parsed.origin !== window.location.origin || parsed.protocol !== "https:" || parsed.search || parsed.hash || !match) {
      setMessage("Este QR não pertence a um cartão oficial Bazar Seguro.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const checked = await verify({ data: { token: match[1] } }) as DriverQrScanResult;
      if (checked.status !== "ACTIVO" || checked.category !== "passageiro") throw new Error("O cartão não está activo ou não pertence a um passageiro.");
      setPassenger(checked);
      setToken(match[1] ?? "");
      setDestination("");
      setFare("");
      setCreated(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível validar o cartão.");
    } finally { setBusy(false); }
  }

  async function startCamera() {
    setMessage("");
    const Detector = (window as unknown as { BarcodeDetector?: DriverQrDetectorConstructor }).BarcodeDetector;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { setMessage("A leitura QR exige ligação HTTPS e acesso à câmara."); return; }
    if (!Detector) { setMessage("Este navegador não suporta leitura QR nativa. Actualiza o Chrome."); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" } } });
      streamRef.current = stream;
      if (!videoRef.current) throw new Error("Não foi possível abrir a câmara.");
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setCameraOn(true);
      const detector = new Detector({ formats: ["qr_code"] });
      const scan = async () => {
        if (!videoRef.current || !streamRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          const raw = codes[0]?.rawValue;
          if (raw) { stopCamera(); await acceptQr(raw); return; }
        } catch { setMessage("Não foi possível ler o QR. Mantém o cartão dentro da moldura."); }
        frameRef.current = requestAnimationFrame(() => void scan());
      };
      frameRef.current = requestAnimationFrame(() => void scan());
    } catch (error) {
      stopCamera();
      const name = error instanceof DOMException ? error.name : "";
      setMessage(name === "NotAllowedError" ? "A permissão da câmara foi recusada. Autoriza a câmara nas definições do navegador." : "Não foi possível abrir a câmara deste telemóvel.");
    }
  }

  async function submitRide(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!passenger || !token) return;
    const parsedFare = Number(fare);
    if (destination.trim().length < 2) { setMessage("Indica o destino da viagem."); return; }
    if (!Number.isInteger(parsedFare) || parsedFare < 100 || parsedFare > 10000000) { setMessage("Indica um preço válido, entre 100 e 10.000.000 Kz."); return; }
    setSaving(true);
    setMessage("");
    try {
      const result = await createRide({ data: { passengerCardToken: token, destinationDescription: destination.trim(), fareKz: parsedFare } });
      setCreated(result);
      toast.success("Viagem registada e iniciada.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível registar a viagem.");
    } finally { setSaving(false); }
  }

  return (
    <section className="space-y-3 rounded-2xl border-2 border-primary/30 bg-primary/5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary"><ScanLine className="h-6 w-6" /></span>
          <div><h2 className="font-display text-lg font-black">Registar viagem por QR</h2><p className="text-xs text-muted-foreground">Identifica o passageiro e regista manualmente destino e preço.</p></div>
        </div>
        <button type="button" onClick={() => { setExpanded(value => !value); setMessage(""); }} className="min-h-11 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">{expanded ? "Fechar" : "Iniciar registo"}</button>
      </div>
      {expanded && (
        <div className="space-y-4 border-t border-primary/20 pt-4">
          {!passenger ? (
            <>
              <p className="text-sm">Aponta a câmara ao QR do cartão Bazar Seguro do passageiro.</p>
              <div className="overflow-hidden rounded-xl border border-border bg-black">
                <video ref={videoRef} playsInline muted className={cameraOn ? "block aspect-video w-full object-cover" : "hidden"} />
                {!cameraOn && <div className="grid aspect-video place-items-center text-center text-sm text-white/70"><Camera className="mb-2 h-8 w-8" />A câmara será activada quando iniciares a leitura.</div>}
              </div>
              <div className="flex flex-wrap gap-2">
                {!cameraOn ? <button type="button" onClick={() => void startCamera()} disabled={busy} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"><Camera className="h-4 w-4" /> Ler QR do passageiro</button> : <button type="button" onClick={stopCamera} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border px-4 py-2 text-sm font-bold"><CameraOff className="h-4 w-4" /> Parar câmara</button>}
              </div>
              {busy && <p className="text-sm">A validar o cartão…</p>}
            </>
          ) : created ? (
            <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
              <p className="flex items-center gap-2 font-bold text-emerald-700"><CheckCircle2 className="h-5 w-5" /> Viagem registada — em andamento</p>
              <p className="text-sm">Passageiro: <b>{created.passengerName}</b></p>
              <p className="text-sm">Destino: <b>{destination}</b></p>
              <p className="text-lg font-black">{created.fareKz.toLocaleString("pt-AO")} Kz</p>
              <p className="text-sm">A viagem já está activa. Quando chegares ao destino, abre o cartão desta viagem no painel e toca em <b>«Cheguei ao destino — concluir»</b>.</p>
              <button type="button" onClick={() => { setPassenger(null); setToken(""); setDestination(""); setFare(""); setCreated(null); setExpanded(false); }} className="min-h-10 rounded-lg border border-border px-3 py-2 text-sm font-bold">Fechar registo</button>
            </div>
          ) : (
            <form onSubmit={submitRide} className="space-y-3">
              <div className="flex items-center gap-3 rounded-xl bg-background p-3">
                <span className="grid h-10 w-10 place-items-center rounded-full bg-primary/10 text-primary"><UserRound className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1"><p className="text-xs text-muted-foreground">Passageiro identificado automaticamente</p><p className="truncate font-bold">{passenger.name}</p><p className="text-xs text-muted-foreground">Identificação: {passenger.public_code}</p></div>
                <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600" />
              </div>
              <label className="block space-y-1 text-sm font-bold">Destino da viagem<input required minLength={2} maxLength={240} value={destination} onChange={event => setDestination(event.target.value)} placeholder="Ex.: Bairro, hospital, mercado…" className="h-12 w-full rounded-xl border border-border bg-background px-3 font-normal" /></label>
              <label className="block space-y-1 text-sm font-bold">Preço combinado (Kz)<input required type="number" inputMode="numeric" min={100} max={10000000} step={1} value={fare} onChange={event => setFare(event.target.value)} placeholder="Ex.: 1500" className="h-12 w-full rounded-xl border border-border bg-background px-3 font-normal" /></label>
              <p className="text-xs text-muted-foreground">Não é necessário GPS nem procurar o bairro no mapa. O motorista informa o destino e o preço acordado com o passageiro.</p>
              <button type="submit" disabled={saving || destination.trim().length < 2 || !fare} className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-primary px-4 py-3 text-sm font-black text-primary-foreground disabled:opacity-50">{saving ? "A registar viagem…" : "Registar e iniciar viagem"}</button>
            </form>
          )}
          {message && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{message}</p>}
        </div>
      )}
    </section>
  );
}

function MototaxiDriverPage() {
  const { user, loading } = useSession();
  const qc = useQueryClient();
  const { data: municipalities } = useMunicipalities();
  const runGetProfile = useServerFn(getMyDriverProfile);
  const runSaveProfile = useServerFn(saveMyDriverProfile);
  const runAvailability = useServerFn(setDriverAvailability);
  const runListRequests = useServerFn(listDriverRequests);
  const runListMyMototaxiReports = useServerFn(listMyMototaxiReports);
  const runListMyMototaxiHistory = useServerFn(listMyMototaxiHistory);
  const runSubmitMototaxiCommissionPayment = useServerFn(submitMototaxiCommissionPayment);
  const runRespond = useServerFn(respondToRideRequest);
  const runProposeFare = useServerFn(proposeMototaxiFare);
  const runAdvance = useServerFn(advanceMototaxiRide);

  const [saving, setSaving] = useState(false);
  const [acceptedPaymentMethods, setAcceptedPaymentMethods] = useState<string[]>(["Dinheiro"]);
  const paymentOptions = ["Dinheiro", "Multicaixa Express", "Transferência bancária", "TPA"];
  const [form, setForm] = useState({
    fullName: "",
    phone: "",
    province: "Bié",
    municipality: "Kuito",
    vehicleType: "moto" as "moto" | "carro",
    vehicleMake: "",
    vehicleModel: "",
    vehicleColor: "",
    vehiclePlate: "",
    biNumber: "",
  });
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [vehiclePhoto, setVehiclePhoto] = useState<File | null>(null);
  const [taxiDocuments, setTaxiDocuments] = useState<Record<"license" | "bi_front" | "bi_back", File | null>>({ license: null, bi_front: null, bi_back: null });
  const [vehiclePhotoPreview, setVehiclePhotoPreview] = useState("");
  const [editingProfile, setEditingProfile] = useState(false);
  const [commissionPaymentRideId, setCommissionPaymentRideId] = useState<string | null>(null);
  const [commissionPaymentDate, setCommissionPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [commissionProof, setCommissionProof] = useState<File | null>(null);
  const [commissionPaymentBusy, setCommissionPaymentBusy] = useState(false);
  const [fareDrafts, setFareDrafts] = useState<Record<string, string>>({});
  const [driverSection, setDriverSection] = useState<DriverSection>("requests");
  const [historyFilter, setHistoryFilter] = useState<DriverHistoryFilter>("todas");
  const [historyPage, setHistoryPage] = useState(0);
  const [liveTrackingState, setLiveTrackingState] = useState<"inactive" | "connecting" | "live" | "error">("inactive");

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

  const driverReports = useQuery({
    queryKey: ["mototaxi-driver-reports", user?.id],
    enabled: !!profile && approved && driverSection === "payments",
    refetchInterval: 15000,
    queryFn: async () => await runListMyMototaxiReports(),
  });

  const driverHistory = useQuery({
    queryKey: ["mototaxi-driver-history", user?.id, historyFilter, historyPage],
    enabled: !!profile && approved && driverSection === "history",
    queryFn: async () => await runListMyMototaxiHistory({
      data: { page: historyPage, pageSize: 20, status: historyFilter },
    }),
  });

  const activeRideRequest = (requests.data ?? []).find((r: any) => ["aceite", "a_caminho", "chegou_passageiro", "em_viagem"].includes(r.status));
  const activeRide = !!activeRideRequest;
  const shouldTrackLocation = approved && (available || activeRide);

  useEffect(() => {
    if (!shouldTrackLocation || !navigator.geolocation) {
      setLiveTrackingState("inactive");
      return;
    }
    setLiveTrackingState("connecting");
    let stopped = false;
    let lastSentAt = 0;
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        if (Date.now() - lastSentAt < 5000) return;
        lastSentAt = Date.now();
        void publishDriverLiveLocation({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
          heading: position.coords.heading,
          speed: position.coords.speed,
        }).then(() => {
          if (!stopped) setLiveTrackingState("live");
        }).catch(() => {
          if (!stopped) setLiveTrackingState("error");
        });
      },
      () => {
        if (!stopped) setLiveTrackingState("error");
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
    return () => {
      stopped = true;
      navigator.geolocation.clearWatch(watchId);
    };
  }, [shouldTrackLocation, user?.id]);
  const pendingDriverRequestCount = (requests.data ?? []).filter((r: any) => ["pendente", "aguarda_proposta"].includes(r.status)).length;
  const driverNavigation: Array<{ key: DriverSection; label: string; count?: number }> = [
    { key: "requests", label: "Pedidos de viagem", count: pendingDriverRequestCount },
    { key: "messages", label: "Mensagens" },
    { key: "profile", label: "Meu perfil" },
    ...(approved ? [
      { key: "history" as const, label: "Viagens feitas" },
      { key: "payments" as const, label: "Pagamentos" },
    ] : []),
    { key: "tools", label: "Cartão e QR" },
  ];

  async function submitProfile(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const normalizedBi = form.biNumber.trim().replace(/[^A-Za-z0-9]/g, "").toUpperCase();
      if (acceptedPaymentMethods.length === 0) throw new Error("Seleciona pelo menos uma forma de pagamento.");
      if (!/^[A-Z0-9]{14}$/.test(normalizedBi)) throw new Error("O número do BI deve conter exatamente 14 caracteres.");
      if (!profile?.photo_path && !photo) throw new Error("A fotografia tipo passe é obrigatória.");
      if (!profile?.vehicle_photo_path && !vehiclePhoto) throw new Error(`A fotografia do ${form.vehicleType === "carro" ? "carro" : "motorizada"} é obrigatória.`);
      if (photo && photo.size > 5 * 1024 * 1024) throw new Error("A fotografia de perfil deve ter no máximo 5 MB.");
      if (vehiclePhoto && vehiclePhoto.size > 5 * 1024 * 1024) throw new Error("A fotografia do veículo deve ter no máximo 5 MB.");

      const taxiDocumentPaths = { licensePhotoPath: profile?.license_photo_path ?? null, biFrontPhotoPath: profile?.bi_front_photo_path ?? null, biBackPhotoPath: profile?.bi_back_photo_path ?? null };
      if (form.vehicleType === "carro") {
        for (const [kind, key] of [["license", "licensePhotoPath"], ["bi_front", "biFrontPhotoPath"], ["bi_back", "biBackPhotoPath"]] as const) {
          const file = taxiDocuments[kind];
          if (!file && !taxiDocumentPaths[key]) throw new Error("Para cadastrar um táxi, envia carta de condução e BI frente e verso.");
          if (!file) continue;
          const allowedTypes = kind === "license" ? ["image/jpeg", "image/png", "image/webp", "application/pdf"] : ["image/jpeg", "image/png", "image/webp"];
          if (!allowedTypes.includes(file.type) || file.size > 5 * 1024 * 1024 || file.size === 0) throw new Error(kind === "license" ? "A carta deve ser JPG, PNG, WebP ou PDF, até 5 MB." : "As fotografias do BI devem ser JPG, PNG ou WebP, até 5 MB.");
          const extension = file.type === "application/pdf" ? "pdf" : file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
          const path = `${user!.id}/${kind}-${crypto.randomUUID()}.${extension}`;
          const { error } = await supabase.storage.from("taxi-private-documents").upload(path, file, { contentType: file.type, upsert: false });
          if (error) throw new Error("Falha ao enviar documento: " + error.message);
          taxiDocumentPaths[key] = path;
        }
      }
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
        vehiclePhotoPath = `${user!.id}/veiculo-${crypto.randomUUID()}.${vehicleExt}`;
        const { error: vehicleUploadError } = await supabase.storage.from("mototaxi-public-photos").upload(vehiclePhotoPath, vehiclePhoto, { upsert: false, contentType: vehiclePhoto.type, cacheControl: "3600" });
        if (vehicleUploadError) throw new Error("Não foi possível guardar a fotografia do veículo: " + vehicleUploadError.message);
      }

      await runSaveProfile({ data: { ...form, biNumber: normalizedBi, photoPath, vehiclePhotoPath, ...taxiDocumentPaths, acceptedPaymentMethods } });
      await qc.invalidateQueries({ queryKey: ["mototaxi-profile", user?.id] });
      setEditingProfile(false);
      setPhoto(null);
      setVehiclePhoto(null);
      setTaxiDocuments({ license: null, bi_front: null, bi_back: null });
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
      await qc.invalidateQueries({ queryKey: ["mototaxi-driver-history", user?.id] });
      await qc.invalidateQueries({ queryKey: ["mototaxi-profile", user?.id] });
      toast.success(accept ? "Pedido aceite! Os novos pedidos ficam bloqueados durante esta viagem." : "Pedido recusado.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível responder ao pedido.");
      await qc.invalidateQueries({ queryKey: ["mototaxi-driver-requests"] });
    }
  }

  async function proposeFare(requestId: string) {
    const parsedFare = Number(fareDrafts[requestId]);
    if (!Number.isInteger(parsedFare) || parsedFare < 100) {
      toast.error("Indica um preço válido, de pelo menos 100 Kz.");
      return;
    }
    try {
      await runProposeFare({ data: { requestId, fareKz: parsedFare } });
      await qc.invalidateQueries({ queryKey: ["mototaxi-driver-requests"] });
      toast.success("Proposta de preço enviada ao passageiro.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível enviar a proposta.");
      await qc.invalidateQueries({ queryKey: ["mototaxi-driver-requests"] });
    }
  }

  async function advance(requestId: string, nextStatus: "a_caminho" | "chegou_passageiro" | "em_viagem" | "concluida") {
    try {
      await runAdvance({ data: { requestId, nextStatus } });
      await qc.invalidateQueries({ queryKey: ["mototaxi-driver-requests"] });
      await qc.invalidateQueries({ queryKey: ["mototaxi-profile", user?.id] });
      await qc.invalidateQueries({ queryKey: ["mototaxi-driver-reports", user?.id] });
      await qc.invalidateQueries({ queryKey: ["mototaxi-driver-history", user?.id] });
      toast.success(({ a_caminho: "Estado registado: a caminho do passageiro.", chegou_passageiro: "Chegada ao passageiro registada.", em_viagem: "Início da viagem registado.", concluida: "Viagem concluída e registada." } as Record<string,string>)[nextStatus]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível atualizar a viagem.");
      await qc.invalidateQueries({ queryKey: ["mototaxi-driver-requests"] });
    }
  }


  async function submitCommissionPayment(ride: any) {
    if (!user || !commissionProof) {
      toast.error("Anexa o comprovativo do pagamento para continuar.");
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(commissionProof.type)) {
      toast.error("O comprovativo deve ser JPG, PNG, WEBP ou PDF.");
      return;
    }
    if (commissionProof.size > 8 * 1024 * 1024) {
      toast.error("O comprovativo deve ter no máximo 8 MB.");
      return;
    }
    setCommissionPaymentBusy(true);
    try {
      const ext = commissionProof.name.split(".").pop()?.toLowerCase() || "pdf";
      const path = `${user.id}/${ride.id}/${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await supabase.storage.from("mototaxi-commission-proofs").upload(path, commissionProof, {
        upsert: false, contentType: commissionProof.type, cacheControl: "3600",
      });
      if (uploadError) throw new Error("Não foi possível enviar o comprovativo: " + uploadError.message);
      await runSubmitMototaxiCommissionPayment({ data: {
        requestId: ride.id,
        amount: Number(ride.commission_amount_kz ?? 0),
        paidOn: commissionPaymentDate,
        proofPath: path,
      } });
      await qc.invalidateQueries({ queryKey: ["mototaxi-driver-reports", user.id] });
      setCommissionPaymentRideId(null);
      setCommissionProof(null);
      toast.success("Comprovativo enviado. A comissão ficou em análise até à confirmação do administrador.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível registar o pagamento.");
    } finally {
      setCommissionPaymentBusy(false);
    }
  }

  if (loading) return <Shell><Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" /></Shell>;
  if (!user) return <Shell><div className="space-y-3 rounded-2xl border border-border bg-card p-5 text-center"><p className="text-sm">A tua sessão não está ativa. Entra na tua conta para abrir o painel de Transportes.</p><Link to="/auth" className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">Entrar na conta</Link></div></Shell>;

  return (
    <Shell>
      <div className="flex items-center gap-2">
        <CarFront className="h-6 w-6 text-primary" />
        <h1 className="font-display text-2xl font-black">Painel de Motorista — Bazar do Bié Transportes</h1>
        <span className="ml-auto rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-bold text-primary">Angola</span>
      </div>

      {approved && (
        <div className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs">
          <span className={"h-2.5 w-2.5 rounded-full " + (liveTrackingState === "live" ? "bg-emerald-500" : liveTrackingState === "error" ? "bg-destructive" : "bg-amber-500")} />
          <span className="font-semibold">GPS em tempo real:</span>
          <span className="text-muted-foreground">{liveTrackingState === "live" ? "a transmitir" : liveTrackingState === "error" ? "sem ligação ou permissão GPS" : liveTrackingState === "connecting" ? "a estabelecer ligação" : "inactivo"}</span>
          {activeRide && <span className="ml-auto font-bold text-primary">Viagem activa</span>}
        </div>
      )}

      {profileQuery.isLoading && <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />}

      {profileQuery.isError && (
        <div className="space-y-2 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
          <p className="font-bold">Não foi possível carregar o teu perfil de motorista.</p>
          <p className="text-muted-foreground">{profileQuery.error instanceof Error ? profileQuery.error.message : "Verifica a ligação e tenta novamente."}</p>
          <button type="button" onClick={() => void profileQuery.refetch()} disabled={profileQuery.isFetching} className="inline-flex min-h-10 items-center justify-center rounded-xl border border-border px-4 py-2 font-semibold disabled:opacity-50">{profileQuery.isFetching ? "A tentar…" : "Tentar novamente"}</button>
        </div>
      )}

      {!profileQuery.isLoading && !profileQuery.isError && (!profile || editingProfile) && (
        <form onSubmit={submitProfile} className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <p className="font-display text-lg font-black">{editingProfile ? "Editar perfil do motorista" : "Registo de motorista"}</p>
          <p className="text-sm text-muted-foreground">Mantém os teus dados, veículo, fotografias e formas de pagamento sempre atualizados. As alterações ficam associadas ao teu perfil.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-sm font-semibold">Nome completo<input required minLength={2} maxLength={120} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" /></label>
            <label className="block space-y-1 text-sm font-semibold">Telefone<input required minLength={6} maxLength={40} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" placeholder="+244 923 000 000" /></label>
            <label className="block space-y-1 text-sm font-semibold">Número do BI<input required minLength={14} maxLength={14} value={form.biNumber} onChange={(e) => setForm({ ...form, biNumber: e.target.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 14) })} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm uppercase" placeholder="14 caracteres" /></label>
            <ProvinceMunicipalitySelect municipalities={municipalities ?? []} value={form.municipality} onChange={(municipality) => setForm((current) => ({ ...current, municipality }))} onProvinceChange={(province) => setForm((current) => ({ ...current, province }))} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" provinceLabel="Província onde operas" municipalityLabel="Município onde operas"/>
            <label className="block space-y-1 text-sm font-semibold">Tipo de veículo
              <select required value={form.vehicleType} onChange={(e) => setForm({ ...form, vehicleType: e.target.value as "moto" | "carro" })} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm">
                <option value="moto">Moto / motorizada</option>
                <option value="carro">Carro</option>
              </select>
            </label>
            <label className="block space-y-1 text-sm font-semibold">Marca do {form.vehicleType === "carro" ? "carro" : "moto"}<input maxLength={60} value={form.vehicleMake} onChange={(e) => setForm({ ...form, vehicleMake: e.target.value })} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" placeholder={form.vehicleType === "carro" ? "Ex.: Toyota" : "Ex.: Honda"} /></label>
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
              <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl border border-border bg-secondary">
                {photoPreview ? <img src={photoPreview} alt="Pré-visualização" className="h-full w-full object-cover" /> : <Camera className="h-7 w-7 text-muted-foreground" />}
              </div>
              <div className="flex flex-wrap gap-2">
                <input type="file" accept="image/*" capture="user" className="hidden" id="driver-photo-camera" onChange={(e) => { const file=e.target.files?.[0]; if(!file) return; setPhoto(file); setPhotoPreview(URL.createObjectURL(file)); }} />
                <input type="file" accept="image/*" className="hidden" id="driver-photo-gallery" onChange={(e) => { const file=e.target.files?.[0]; if(!file) return; setPhoto(file); setPhotoPreview(URL.createObjectURL(file)); }} />
                <label htmlFor="driver-photo-camera" className="inline-flex min-h-11 cursor-pointer items-center rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground">Abrir câmera</label>
                <label htmlFor="driver-photo-gallery" className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-border bg-background px-3 py-2 text-sm font-bold">Escolher na galeria</label>
                <p className="basis-full text-xs font-normal text-muted-foreground">Podes tirar uma nova foto ou selecionar uma foto já existente. Até 5 MB.</p>
              </div>
            </div>
          </label>
          <label className="block space-y-2 text-sm font-semibold">
            Fotografia do veículo
            <div className="flex items-center gap-3">
              <div className="grid h-20 w-28 shrink-0 place-items-center overflow-hidden rounded-2xl border border-border bg-secondary">
                {vehiclePhotoPreview ? <img src={vehiclePhotoPreview} alt="Pré-visualização do veículo" className="h-full w-full object-cover" /> : form.vehicleType === "carro" ? <CarFront className="h-7 w-7 text-muted-foreground" /> : <Bike className="h-7 w-7 text-muted-foreground" />}
              </div>
              <div className="flex flex-wrap gap-2">
                <input type="file" accept="image/*" capture="environment" className="hidden" id="vehicle-photo-camera" onChange={(e) => { const file=e.target.files?.[0]; if(!file) return; setVehiclePhoto(file); setVehiclePhotoPreview(URL.createObjectURL(file)); }} />
                <input type="file" accept="image/*" className="hidden" id="vehicle-photo-gallery" onChange={(e) => { const file=e.target.files?.[0]; if(!file) return; setVehiclePhoto(file); setVehiclePhotoPreview(URL.createObjectURL(file)); }} />
                <label htmlFor="vehicle-photo-camera" className="inline-flex min-h-11 cursor-pointer items-center rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground">Abrir câmera</label>
                <label htmlFor="vehicle-photo-gallery" className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-border bg-background px-3 py-2 text-sm font-bold">Escolher na galeria</label>
                <p className="basis-full text-xs font-normal text-muted-foreground">Mostra claramente o veículo. Podes usar a câmera ou uma foto da galeria. Até 5 MB.</p>
              </div>
            </div>
          </label>
          {form.vehicleType === "carro" && <fieldset className="space-y-3 rounded-xl border border-primary/30 p-4"><legend className="px-2 font-bold">Documentos obrigatórios do taxista</legend><p className="text-xs text-muted-foreground">As fotografias são privadas e acessíveis apenas ao titular e à administração autorizada.</p>{([["license","Carta de condução","license_photo_path"],["bi_front","Bilhete de Identidade — frente","bi_front_photo_path"],["bi_back","Bilhete de Identidade — verso","bi_back_photo_path"]] as const).map(([kind,label,path]) => <label key={kind} className="block space-y-1 text-sm font-semibold">{label}{profile?.[path] && <span className="ml-2 text-xs text-emerald-700">Documento já enviado</span>}<input type="file" accept={kind === "license" ? "image/jpeg,image/png,image/webp,application/pdf,.pdf" : "image/jpeg,image/png,image/webp"} required={!profile?.[path]} onChange={(e) => setTaxiDocuments(old => ({ ...old, [kind]: e.target.files?.[0] ?? null }))} className="block w-full rounded-xl border border-border p-3 text-sm" /><span className="block text-xs font-normal text-muted-foreground">{kind === "license" ? "Fotografia ou PDF legível, até 5 MB." : "Fotografia legível, até 5 MB."}</span></label>)}</fieldset>}
          {editingProfile && <button type="button" onClick={() => { setEditingProfile(false); setPhoto(null); setVehiclePhoto(null); }} className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-border px-4 py-3 text-sm font-semibold">Cancelar</button>}
          <button disabled={saving} className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-50">
            {saving ? "A guardar…" : "Guardar perfil"}
          </button>
        </form>
      )}


      {profile && approved && (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-primary/5 p-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Estado do motorista</p>
            <p className="mt-1 flex items-center gap-2 font-bold">
              <span className={`h-2.5 w-2.5 rounded-full ${activeRide ? "bg-blue-500" : available ? "bg-emerald-500" : "bg-muted-foreground"}`} />
              {activeRide ? "Em viagem" : available ? "Disponível para pedidos" : "Indisponível"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{activeRide ? "Conclui a viagem ativa para voltar a receber solicitações." : available ? "O painel verifica novos pedidos automaticamente." : "Fica disponível para começares a receber pedidos de viagem."}</p>
          </div>
          {!activeRide && (
            <button type="button" onClick={() => void toggleAvailability(!available)} className={`min-h-11 rounded-xl px-4 py-2 text-sm font-bold ${available ? "border border-border bg-background text-foreground" : "bg-emerald-600 text-white"}`}>
              {available ? "Ficar indisponível" : "Ficar disponível"}
            </button>
          )}
        </section>
      )}

      {profile && !editingProfile && (
        <nav className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" role="tablist" aria-label="Secções do painel do motorista">
          {driverNavigation.map(({ key, label, count }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={driverSection === key}
              onClick={() => setDriverSection(key)}
              className={`flex min-h-12 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-sm font-bold transition ${driverSection === key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:border-primary/40"}`}
            >
              <span className="flex min-w-0 items-center gap-2">
                {key === "requests" ? <ClipboardList className="h-4 w-4 shrink-0" /> : key === "messages" ? <MessageCircle className="h-4 w-4 shrink-0" /> : key === "profile" ? <UserRound className="h-4 w-4 shrink-0" /> : key === "history" ? <History className="h-4 w-4 shrink-0" /> : key === "payments" ? <Wallet className="h-4 w-4 shrink-0" /> : <ShieldCheck className="h-4 w-4 shrink-0" />}
                <span className="truncate">{label}</span>
              </span>
              {key === "requests" && pendingDriverRequestCount > 0 && (
                <span className="relative inline-flex h-3 w-3 shrink-0" aria-label={`${pendingDriverRequestCount} pedidos por responder`}>
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-70" />
                  <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white/80" />
                </span>
              )}
              {count !== undefined && count > 0 && (
                <span className="rounded-full bg-background/25 px-2 py-0.5 text-xs tabular-nums">{count}</span>
              )}
            </button>
          ))}
        </nav>
      )}

      {profile && !approved && driverSection === "requests" && (
        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
          <p className="font-bold">A recepção de pedidos ainda não está activa.</p>
          <p className="mt-1 text-muted-foreground">{APPROVAL_LABEL[profile.approval_status] ?? "O teu perfil ainda não foi aprovado."} Depois da aprovação, activa o estado disponível para receber viagens.</p>
          <button type="button" onClick={() => setDriverSection("profile")} className="mt-3 min-h-10 rounded-lg border border-border px-3 py-2 text-xs font-bold">Ver o meu perfil</button>
        </section>
      )}

      {profile && !editingProfile && (
        <>
          {driverSection === "messages" && <ChatInbox />}

          {driverSection === "profile" && (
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
                {profile.vehicle_photo_path && <img src={import.meta.env["VITE_SUPABASE_URL"] + "/storage/v1/object/public/mototaxi-public-photos/" + profile.vehicle_photo_path} alt="Foto do veículo" className="h-32 w-full rounded-xl object-cover" />}
              </div>
            )}
            <p className="mt-2 flex items-center gap-3 text-sm">
              <span className="flex items-center gap-1"><CarFront className="h-4 w-4 text-primary" /> {profile.vehicle_type === "carro" ? "Carro" : "Moto"}</span>
              <span className="flex items-center gap-1"><Star className="h-4 w-4 text-primary" /> {profile.rating > 0 ? profile.rating.toFixed(1) : "Novo"}</span>
              <span>{profile.trips_count} viagens</span>
              <span>{[profile.vehicle_make, profile.vehicle_model, profile.vehicle_color, profile.vehicle_plate].filter(Boolean).join(" · ")}</span>
            </p>
            <button
              onClick={() => {
                setForm({
                  fullName: profile.full_name,
                  phone: profile.phone,
                  province: profile.province || "Bié",
          municipality: profile.municipality,
                  vehicleType: profile.vehicle_type ?? "moto",
                  vehicleMake: profile.vehicle_make,
                  vehicleModel: profile.vehicle_model,
                  vehicleColor: profile.vehicle_color,
                  vehiclePlate: profile.vehicle_plate,
                  biNumber: profile.bi_number ?? "",
                });
                setAcceptedPaymentMethods(profile.accepted_payment_methods?.length ? profile.accepted_payment_methods : ["Dinheiro"]);
                setPhoto(null);
                setVehiclePhoto(null);
                setPhotoPreview(profile.photo_path ? import.meta.env["VITE_SUPABASE_URL"] + "/storage/v1/object/public/mototaxi-public-photos/" + profile.photo_path : "");
                setVehiclePhotoPreview(profile.vehicle_photo_path ? import.meta.env["VITE_SUPABASE_URL"] + "/storage/v1/object/public/mototaxi-public-photos/" + profile.vehicle_photo_path : "");
                setEditingProfile(true);
              }}
              className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-border px-4 py-3 text-sm font-bold"
            >
              Editar dados, fotografias e pagamentos
            </button>
          </div>

          )}

          {approved && driverSection === "requests" && (
            <div className="space-y-3">
              <h2 className="font-display text-lg font-black">Pedidos de viagem</h2>
              {requests.isLoading && <Loader2 className="h-6 w-6 animate-spin text-primary" />}
              {requests.isError && (
                <div className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
                  <p className="font-semibold">Não foi possível carregar os pedidos de viagem.</p>
                  <p className="text-muted-foreground">{requests.error instanceof Error ? requests.error.message : "Verifica a ligação e tenta novamente."}</p>
                  <button type="button" onClick={() => void requests.refetch()} disabled={requests.isFetching} className="font-bold underline disabled:opacity-50">{requests.isFetching ? "A tentar…" : "Tentar novamente"}</button>
                </div>
              )}
              {!requests.isError && requests.data && requests.data.length === 0 && (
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
                  {r.status === "aguarda_proposta" ? (
                    <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
                      <p className="text-sm font-bold">Este bairro não apareceu no mapa. Conheces o local?</p>
                      <label className="block space-y-1 text-sm font-semibold">Quanto cobrarias neste local (Kz)?
                        <input type="number" min="100" max="10000000" step="50" value={fareDrafts[r.id] ?? ""} onChange={(e) => setFareDrafts((old) => ({ ...old, [r.id]: e.target.value }))} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" placeholder="Indica o preço da viagem" />
                      </label>
                      <button type="button" onClick={() => void proposeFare(r.id)} className="min-h-11 w-full rounded-xl bg-primary px-3 py-2 text-sm font-bold text-primary-foreground">Enviar proposta ao passageiro</button>
                    </div>
                  ) : r.status === "proposta_enviada" ? (
                    <div className="space-y-1 rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm">
                      <p className="font-bold">Proposta enviada ao passageiro</p>
                      <p className="text-lg font-black">{Number(r.driver_proposed_fare_kz ?? 0).toLocaleString("pt-AO")} Kz</p>
                      <p className="text-muted-foreground">A aguardar a decisão do passageiro.</p>
                    </div>
                  ) : r.status === "pendente" && Array.isArray(r.trip_events) && r.trip_events.some((event: any) => typeof event?.label === "string" && event.label.includes("[BAZAR_SEGURO_QR_DRIVER_INITIATED]")) ? (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
                      <p className="font-bold">Pedido enviado ao passageiro</p>
                      <p className="text-muted-foreground">A aguardar que o passageiro aceite ou recuse. Não precisas de confirmar novamente.</p>
                    </div>
                  ) : r.status === "pendente" ? (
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
                        <p className="text-sm"><b>Pagamento:</b> {(r as any).payment_method || "Método não registado"}</p>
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


          {approved && driverSection === "payments" && (
            <section className="space-y-3 rounded-2xl border border-border bg-card p-4">
              <div>
                <h2 className="font-display text-xl font-black">Comissões e pagamentos</h2>
                <p className="mt-1 text-sm text-muted-foreground">Consulta os valores das viagens concluídas e acompanha as comissões por regularizar, em análise ou já confirmadas.</p>
              </div>
              {driverReports.isLoading ? <Loader2 className="h-6 w-6 animate-spin text-primary" /> : driverReports.error ? (
                <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">Não foi possível carregar o teu relatório. <button className="font-bold underline" onClick={() => void driverReports.refetch()}>Tentar novamente</button></div>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                    {[
                      ["Viagens concluídas", String(driverReports.data?.totals.completed ?? 0)],
                      ["Valor das viagens", `${Number(driverReports.data?.totals.fare ?? 0).toLocaleString("pt-AO")} Kz`],
                      ["Comissões acumuladas", `${Number(driverReports.data?.totals.commission ?? 0).toLocaleString("pt-AO")} Kz`],
                      ["Comissões por regularizar", `${Number(driverReports.data?.totals.pendingCommission ?? 0).toLocaleString("pt-AO")} Kz`],
                      ["Comissões em análise", `${Number(driverReports.data?.totals.reviewCommission ?? 0).toLocaleString("pt-AO")} Kz`],
                      ["Comissões regularizadas", `${Number(driverReports.data?.totals.paidCommission ?? 0).toLocaleString("pt-AO")} Kz`],
                    ].map(([label, value]) => <div key={label} className="rounded-xl bg-secondary/60 p-3"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-lg font-black">{value}</p></div>)}
                  </div>


                  <section className="space-y-3 rounded-2xl border border-primary/25 bg-card p-4">
                    <div>
                      <h3 className="flex items-center gap-2 font-display text-lg font-black"><Wallet className="h-5 w-5 text-primary" /> Comissões e pagamentos</h3>
                      <p className="mt-1 text-sm text-muted-foreground">Esta área fica sempre disponível no teu painel. Paga por referência e envia o comprovativo para análise do administrador.</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl bg-secondary/60 p-3"><p className="text-xs font-semibold text-muted-foreground">Entidade</p><p className="mt-1 font-mono text-lg font-black">00116</p></div>
                      <div className="rounded-xl bg-secondary/60 p-3"><p className="text-xs font-semibold text-muted-foreground">Referência</p><p className="mt-1 font-mono text-lg font-black">926892288</p></div>
                    </div>
                    <p className="rounded-xl bg-primary/5 p-3 text-xs text-muted-foreground">O valor de cada comissão é calculado automaticamente após a conclusão da viagem. Não é necessário IBAN. O comprovativo só fica confirmado quando o administrador o aprovar.</p>
                    <div className="space-y-2">
                      {(() => {
                        const rides = (driverReports.data?.rides ?? []).filter((r: any) => r.status === "concluida");
                        const pendingPayments = rides.filter((r: any) => !["pago", "isento", "em_analise"].includes(r.commission_status));
                        const inReviewPayments = rides.filter((r: any) => r.commission_status === "em_analise");
                        return <>
                          {pendingPayments.map((r: any) => <article key={r.id} className="rounded-xl border border-border p-3">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="font-semibold">{r.pickup_description || "Origem GPS"} → {r.destination_description || "Destino"}</p>
                                <p className="mt-1 text-xs text-muted-foreground">{r.completed_at ? new Date(r.completed_at).toLocaleDateString("pt-AO", { timeZone: "Africa/Luanda" }) : "Data não indicada"} · Taxa: {Number(r.commission_rate_pct ?? 0).toLocaleString("pt-AO")}%</p>
                                <p className="mt-1 text-sm font-black">Comissão por pagar: {Number(r.commission_amount_kz ?? 0).toLocaleString("pt-AO")} Kz</p>
                              </div>
                              <button type="button" onClick={() => { setCommissionPaymentRideId(r.id); setCommissionPaymentDate(new Date().toISOString().slice(0, 10)); setCommissionProof(null); }} className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground"><Wallet className="h-4 w-4" /> Informar pagamento</button>
                            </div>
                            {commissionPaymentRideId === r.id && <form className="mt-3 space-y-3 rounded-xl bg-secondary/40 p-3" onSubmit={(e) => { e.preventDefault(); void submitCommissionPayment(r); }}>
                              <label className="block space-y-1 text-sm font-semibold">Valor da comissão (Kz)<input readOnly value={Number(r.commission_amount_kz ?? 0)} className="h-11 w-full rounded-xl border border-border bg-background px-3" /></label>
                              <label className="block space-y-1 text-sm font-semibold">Data do pagamento<input required type="date" value={commissionPaymentDate} onChange={(e) => setCommissionPaymentDate(e.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3" /></label>
                              <label className="block space-y-1 text-sm font-semibold">Comprovativo (obrigatório)<input required type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setCommissionProof(e.target.files?.[0] ?? null)} className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-primary file:px-3 file:py-2 file:font-semibold file:text-primary-foreground" /></label>
                              <p className="text-xs text-muted-foreground">JPG, PNG, WEBP ou PDF · máximo 8 MB.</p>
                              <div className="flex flex-wrap gap-2"><button type="submit" disabled={commissionPaymentBusy || !commissionProof} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground disabled:opacity-50">{commissionPaymentBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />} Enviar comprovativo</button><button type="button" onClick={() => { setCommissionPaymentRideId(null); setCommissionProof(null); }} className="min-h-10 rounded-xl border border-border px-4 py-2 text-sm font-semibold">Cancelar</button></div>
                            </form>}
                          </article>)}
                          {inReviewPayments.map((r: any) => <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-500/25 bg-blue-500/5 p-3">
                            <div><p className="text-sm font-semibold">{r.pickup_description || "Origem GPS"} → {r.destination_description || "Destino"}</p><p className="text-xs text-muted-foreground">Comprovativo enviado · Comissão de {Number(r.commission_amount_kz ?? 0).toLocaleString("pt-AO")} Kz</p></div>
                            <span className="rounded-full bg-blue-500/10 px-3 py-1 text-xs font-bold text-blue-700">Em análise</span>
                          </div>)}
                          {pendingPayments.length === 0 && inReviewPayments.length === 0 && <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">Não tens comissões por pagar neste momento.</p>}
                        </>;
                      })()}
                    </div>
                  </section>

                </>
              )}
            </section>
          )}

          {approved && driverSection === "history" && (
            <section className="space-y-4 rounded-2xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-black">Histórico de viagens</h2>
                  <p className="mt-1 text-sm text-muted-foreground">Consulta viagens concluídas, canceladas, recusadas, expiradas e em andamento.</p>
                </div>
                <span className="rounded-full bg-secondary px-3 py-1 text-xs font-bold">{driverHistory.data?.total ?? 0} registo(s)</span>
              </div>

              <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar histórico de viagens">
                {([
                  ["todas", "Todas"],
                  ["concluida", "Concluídas"],
                  ["cancelado", "Canceladas"],
                  ["recusado", "Recusadas"],
                  ["expirado", "Expiradas"],
                  ["ativas", "Em curso"],
                  ["pendente", "Pendentes"],
                  ["aguarda_proposta", "Aguardam preço"],
                  ["proposta_enviada", "Preço enviado"],
                ] as Array<[DriverHistoryFilter, string]>).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => { setHistoryFilter(value); setHistoryPage(0); }}
                    aria-pressed={historyFilter === value}
                    className={`min-h-10 rounded-full border px-3 py-2 text-xs font-bold ${historyFilter === value ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {driverHistory.isLoading ? (
                <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin text-primary" /> A carregar viagens…</div>
              ) : driverHistory.isError ? (
                <div className="space-y-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm">
                  <p className="font-semibold">Não foi possível carregar o histórico.</p>
                  <p className="text-muted-foreground">{driverHistory.error instanceof Error ? driverHistory.error.message : "Verifica a ligação e tenta novamente."}</p>
                  <button type="button" onClick={() => void driverHistory.refetch()} className="font-bold underline">Tentar novamente</button>
                </div>
              ) : !driverHistory.data?.rides.length ? (
                <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">Não existem viagens nesta categoria.</p>
              ) : (
                <div className="space-y-3">
                  {driverHistory.data.rides.map((ride: any) => {
                    const statusLabels: Record<string, string> = {
                      pendente: "Pendente",
                      aguarda_proposta: "A aguardar preço",
                      proposta_enviada: "Preço enviado",
                      aceite: "Aceite",
                      a_caminho: "A caminho",
                      chegou_passageiro: "No ponto de encontro",
                      em_viagem: "Em andamento",
                      concluida: "Concluída",
                      cancelado: "Cancelada",
                      recusado: "Recusada",
                      expirado: "Expirada",
                    };
                    const statusClass = ride.status === "concluida"
                      ? "bg-emerald-500/15 text-emerald-700"
                      : ["cancelado", "recusado", "expirado"].includes(ride.status)
                        ? "bg-destructive/10 text-destructive"
                        : ["aceite", "a_caminho", "chegou_passageiro", "em_viagem"].includes(ride.status)
                          ? "bg-primary/10 text-primary"
                          : "bg-amber-500/15 text-amber-700";
                    const events = Array.isArray(ride.trip_events) ? ride.trip_events : [];
                    return (
                      <article key={ride.id} className="space-y-3 rounded-xl border border-border p-3 sm:p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-bold">{ride.pickup_description || "Origem não indicada"} <span className="text-primary">→</span> {ride.destination_description || "Destino não indicado"}</p>
                            <p className="mt-1 text-sm text-muted-foreground">Passageiro: {ride.passenger_name || "Não indicado"} · {ride.payment_method || "Pagamento não registado"}</p>
                          </div>
                          <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${statusClass}`}>{statusLabels[ride.status] ?? ride.status}</span>
                        </div>
                        <div className="grid gap-2 rounded-lg bg-secondary/50 p-3 text-sm sm:grid-cols-2">
                          <p><span className="text-muted-foreground">Valor: </span><strong>{Number(ride.fare_estimate_kz ?? 0).toLocaleString("pt-AO")} Kz</strong></p>
                          <p><span className="text-muted-foreground">Registada: </span>{ride.created_at ? new Date(ride.created_at).toLocaleString("pt-AO", { timeZone: "Africa/Luanda" }) : "—"}</p>
                          {ride.completed_at && <p><span className="text-muted-foreground">Concluída: </span>{new Date(ride.completed_at).toLocaleString("pt-AO", { timeZone: "Africa/Luanda" })}</p>}
                          {ride.commission_amount_kz != null && <p><span className="text-muted-foreground">Comissão: </span>{Number(ride.commission_amount_kz).toLocaleString("pt-AO")} Kz</p>}
                        </div>
                        {events.length > 0 && (
                          <details className="rounded-lg bg-secondary/40 p-3">
                            <summary className="cursor-pointer text-sm font-semibold">Ver sequência da viagem ({events.length})</summary>
                            <div className="mt-2 space-y-2 border-l-2 border-border pl-3">
                              {events.map((event: any, index: number) => (
                                <p key={index} className="text-xs text-muted-foreground">
                                  {event.label ?? event.status} · {event.at ? new Date(event.at).toLocaleString("pt-AO", { timeZone: "Africa/Luanda" }) : "Hora não registada"}
                                </p>
                              ))}
                            </div>
                          </details>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}

              {driverHistory.data && driverHistory.data.total > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                  <p className="text-xs text-muted-foreground">
                    A mostrar {historyPage * 20 + 1}–{Math.min((historyPage + 1) * 20, driverHistory.data.total)} de {driverHistory.data.total} viagens
                  </p>
                  <div className="flex gap-2">
                    <button type="button" disabled={historyPage === 0 || driverHistory.isFetching} onClick={() => setHistoryPage(page => Math.max(0, page - 1))} className="min-h-10 rounded-lg border border-border px-3 py-2 text-sm font-semibold disabled:opacity-40">Anterior</button>
                    <button type="button" disabled={(historyPage + 1) * 20 >= driverHistory.data.total || driverHistory.isFetching} onClick={() => setHistoryPage(page => page + 1)} className="min-h-10 rounded-lg border border-border px-3 py-2 text-sm font-semibold disabled:opacity-40">Seguinte</button>
                  </div>
                </div>
              )}
            </section>
          )}

          {driverSection === "tools" && (
            <div className="space-y-4">
              <section className="flex flex-col gap-3 rounded-2xl border border-primary/25 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-bold">Recebe pedidos de viagem mesmo com o site fechado</p>
                  <p className="mt-1 text-sm text-muted-foreground">Ativa as notificações deste dispositivo para seres avisado assim que chegar uma solicitação.</p>
                </div>
                <Link to="/notificacoes" className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground">Ativar notificações</Link>
              </section>
              {approved && <DriverQrRideRegistration />}
              <Link to="/bazar-seguro" className="flex items-center gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 transition hover:bg-primary/10">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><ShieldCheck className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">O meu cartão Bazar Seguro</span>
                  <span className="mt-1 block text-xs text-muted-foreground">Consulta, verifica ou imprime o teu cartão. A emissão exige BI verificado e aprovação administrativa.</span>
                </span>
                <span className="mr-2 text-xs font-bold text-primary">Abrir</span>
                <span aria-hidden="true" className="text-primary">›</span>
              </Link>
            </div>
          )}
        </>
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
