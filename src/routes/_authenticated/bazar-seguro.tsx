import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Printer, RefreshCw, ShieldCheck, ScanLine, Camera, CameraOff, CheckCircle2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { SafetyCard, printSafetyCard } from "@/components/safety-card";
import { getMySafetyCards, verifySafetyCard, resolveSafetyCardForRide } from "@/lib/safety-card.functions";
import { NOINDEX, seoHead, SITE_URL } from "@/lib/seo";

export const Route = createFileRoute("/_authenticated/bazar-seguro")({
  head: () => {
    const head = seoHead({
      path: "/bazar-seguro",
      title: "Meu cartão Bazar Seguro — Bazar do Bié",
      description: "Cartões pessoais de identificação Bazar Seguro.",
    });
    return { ...head, meta: [...head.meta, NOINDEX] };
  },
  component: MySafetyCards,
});

function MySafetyCards() {
  const load = useServerFn(getMySafetyCards);
  const cards = useQuery({
    queryKey: ["my-safety-cards"],
    queryFn: () => load(),
    refetchInterval: 30_000,
  });
  return (
    <>
      <SiteHeader showSearch={false} />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 pb-24">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="flex items-center gap-2 font-display text-2xl font-bold">
            <ShieldCheck className="text-primary" /> Bazar Seguro
          </h1>
          <Button asChild variant="outline"><a href="#scanner"><ScanLine /> Ler cartão</a></Button>
          <Button variant="outline" onClick={() => void cards.refetch()}>
            <RefreshCw /> Actualizar
          </Button>
        </div>
        <SafetyCardScanner />
        {cards.isPending ? (
          <p role="status">A carregar cartões…</p>
        ) : cards.isError ? (
          <p role="alert" className="text-destructive">
            {cards.error.message}
          </p>
        ) : cards.data.length === 0 ? (
          <div className="space-y-4 border-t border-border py-6">
            <h2 className="text-lg font-semibold">Ainda não tens cartão emitido</h2>
            <p className="text-muted-foreground">
              A emissão depende da verificação do BI. Para motoristas, também é necessária a
              aprovação do cadastro.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild variant="outline">
                <Link to="/mototaxi-passageiro">Área do passageiro</Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/mototaxi-motorista">Área do motorista</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid gap-8 md:grid-cols-2">
            {cards.data.map((card) => (
              <section className="min-w-0 space-y-3" key={card.public_code}>
                <SafetyCard
                  card={card}
                  url={`${SITE_URL}/bazar-seguro/verificar/${card.token}`}
                />
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={(event) => printSafetyCard(event.currentTarget.closest("section")?.querySelector(".safety-card") as HTMLElement | null)}>
                    <Printer /> Imprimir / Guardar PDF
                  </Button>
                  <Button variant="link" asChild>
                    <Link to="/bazar-seguro/verificar/$token" params={{ token: card.token }}>
                      Verificar cartão
                    </Link>
                  </Button>
                </div>
              </section>
            ))}
          </div>
        )}
      </main>
      <SiteFooter />
    </>
  );
}


type BarcodeDetectorLike = {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
};
type BarcodeDetectorConstructor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

function SafetyCardScanner() {
  const verify = useServerFn(verifySafetyCard);
  const resolveForRide = useServerFn(resolveSafetyCardForRide);
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const frameRef = useRef<number | null>(null);
  const [cameraOn, setCameraOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<Awaited<ReturnType<typeof verify>> | null>(null);
  const [rideTarget, setRideTarget] = useState<Awaited<ReturnType<typeof resolveForRide>> | null>(null);

  function stopCamera() {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  }

  useEffect(() => () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  async function startCamera() {
    setMessage("");
    setResult(null);
    setRideTarget(null);
    const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setMessage("A câmara exige HTTPS e um navegador com acesso a dispositivos de vídeo.");
      return;
    }
    if (!Detector) {
      setMessage("Este navegador não suporta leitura QR nativa. Actualiza o Chrome ou utiliza outro dispositivo compatível.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" } } });
      streamRef.current = stream;
      if (!videoRef.current) throw new Error("Não foi possível iniciar a pré-visualização da câmara.");
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setCameraOn(true);
      const detector = new Detector({ formats: ["qr_code"] });
      const scan = async () => {
        if (!videoRef.current || !streamRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          const raw = codes[0]?.rawValue;
          if (raw) {
            stopCamera();
            await verifyScannedValue(raw);
            return;
          }
        } catch {
          setMessage("Não foi possível ler o QR Code. Mantém o cartão dentro da moldura e tenta novamente.");
        }
        frameRef.current = requestAnimationFrame(() => void scan());
      };
      frameRef.current = requestAnimationFrame(() => void scan());
    } catch (error) {
      stopCamera();
      const name = error instanceof DOMException ? error.name : "";
      setMessage(name === "NotAllowedError" ? "A permissão da câmara foi recusada. Autoriza a câmara nas definições do navegador." : name === "NotFoundError" ? "Não foi encontrada uma câmara neste dispositivo." : "Não foi possível abrir a câmara. Verifica se outra aplicação a está a utilizar.");
    }
  }

  async function verifyScannedValue(raw: string) {
    let parsed: URL;
    try { parsed = new URL(raw); } catch { setMessage("Este QR Code não contém um endereço de cartão Bazar Seguro válido."); return; }
    const match = parsed.pathname.match(/^\/bazar-seguro\/verificar\/([a-f0-9]{64})$/);
    if (parsed.origin !== SITE_URL || parsed.protocol !== "https:" || parsed.search || parsed.hash || !match) {
      setMessage("QR Code rejeitado: só são aceites cartões oficiais do Bazar do Bié.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const checked = await verify({ data: { token: match[1] } });
      setResult(checked);
      if (checked.status !== "ACTIVO") return;
      const resolved = await resolveForRide({ data: { token: match[1] } });
      setRideTarget(resolved);
      if (resolved.category === "motorista") {
        sessionStorage.setItem("bazar-seguro-trip-context-v1", JSON.stringify({
          category: resolved.category,
          holderId: resolved.holderId,
          name: resolved.name,
          lat: resolved.lat,
          lng: resolved.lng,
          scannedAt: new Date().toISOString(),
        }));
        toast.success("Motorista identificado. A abrir a área de transporte.");
        await navigate({ to: "/mototaxi" });
      } else {
        sessionStorage.setItem("bazar-seguro-trip-context-v1", JSON.stringify({
          passengerCardToken: match[1],
          passengerName: resolved.name,
          scannedAt: new Date().toISOString(),
        }));
        toast.success("Passageiro identificado. A abrir o formulário de destino.");
        await navigate({ to: "/mototaxi-motorista/nova-viagem" });
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível associar este cartão a um perfil de transporte válido.");
    } finally {
      setBusy(false);
    }
  }

  const active = result?.status === "ACTIVO";
  return (
    <section id="scanner" className="scroll-mt-24 space-y-3 rounded-2xl border border-primary/30 bg-card p-4">
      <div className="flex items-center gap-2"><ScanLine className="h-5 w-5 text-primary" /><div><h2 className="font-display text-lg font-black">Ler cartão Bazar Seguro</h2><p className="text-xs text-muted-foreground">Valida o cartão e identifica o perfil de transporte associado.</p></div></div>
      {!result && (
        <>
          <div className="overflow-hidden rounded-xl border border-border bg-black">
            <video ref={videoRef} playsInline muted className={cameraOn ? "block aspect-video w-full object-cover" : "hidden"} />
            {!cameraOn && <div className="grid aspect-video place-items-center text-center text-sm text-white/70"><Camera className="mb-2 h-8 w-8" /><span>A câmara só será activada quando tocares no botão.</span></div>}
          </div>
          <div className="flex flex-wrap gap-2">
            {!cameraOn ? <Button onClick={() => void startCamera()} disabled={busy}><Camera /> Activar câmara e ler QR</Button> : <Button variant="outline" onClick={stopCamera}><CameraOff /> Parar câmara</Button>}
          </div>
        </>
      )}
      {busy && <p role="status" className="text-sm">A validar o cartão e a identificar o perfil…</p>}
      {message && <p role="alert" className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm"><AlertTriangle className="mr-2 inline h-4 w-4" />{message}</p>}
      {result && (
        <div className={"space-y-3 rounded-xl border p-4 " + (active ? "border-emerald-500/40 bg-emerald-500/10" : "border-rose-500/40 bg-rose-500/10")}>
          <p className="flex items-center gap-2 font-black">{active ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <AlertTriangle className="h-5 w-5 text-rose-600" />}{result.status}</p>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {([["Nome",result.name],["Categoria",result.category],["Município",result.municipality],["Código",result.public_code],["Veículo",[result.vehicle_make,result.vehicle_model,result.vehicle_color].filter(Boolean).join(" · ")],["Matrícula",result.vehicle_plate]] as const).filter(([,v])=>Boolean(v)).map(([label,value])=><div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words font-semibold">{value}</dd></div>)}
          </dl>
          {rideTarget?.category === "passageiro" && <p className="text-sm font-semibold">Passageiro confirmado: {rideTarget.name}. O pedido de viagem iniciado pelo motorista ainda precisa de confirmação do passageiro no respectivo dispositivo.</p>}
          <p className="text-xs text-muted-foreground">A validação confirma o estado do cartão, não a identidade física do portador. Compara os dados com a pessoa presente.</p>
          <Button variant="outline" onClick={() => { setResult(null); setRideTarget(null); setMessage(""); }}> <ScanLine /> Ler outro cartão</Button>
        </div>
      )}
    </section>
  );
}
