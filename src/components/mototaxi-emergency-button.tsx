import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { createMototaxiEmergencyAlert } from "@/lib/mototaxi.functions";

type Props = { requestId: string; actor: "passageiro" | "motorista" };

export function MototaxiEmergencyButton({ requestId, actor }: Props) {
  const sendAlert = useServerFn(createMototaxiEmergencyAlert);
  const [busy, setBusy] = useState(false);

  async function trigger() {
    if (busy) return;
    const confirmed = window.confirm("Confirmas que estás numa situação de emergência? O Bazar do Bié será alertado com os dados desta viagem e a tua localização disponível.");
    if (!confirmed) return;
    setBusy(true);
    try {
      let location: { latitude?: number; longitude?: number; accuracy?: number } = {};
      if (navigator.geolocation) {
        try {
          const position = await new Promise<GeolocationPosition>((resolve, reject) =>
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              enableHighAccuracy: true,
              timeout: 7000,
              maximumAge: 15000,
            }),
          );
          location = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracy: position.coords.accuracy,
          };
        } catch {
          // O alerta continua mesmo sem GPS; o servidor usa a última posição da viagem.
        }
      }
      const result = await sendAlert({
        data: {
          requestId,
          actor,
          latitude: location.latitude,
          longitude: location.longitude,
          accuracy: location.accuracy,
        },
      });
      if (result.alertRecorded) {
        toast.success("Alerta SOS registado. A notificação WhatsApp será activada quando existir um número receptor separado. Contacta também o Bazar por chamada.");
      } else {
        toast.error("Não foi possível confirmar o registo do alerta SOS. Contacta imediatamente o Bazar por chamada.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar o alerta SOS.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void trigger()}
      disabled={busy}
      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-red-600 bg-red-600 px-4 py-3 text-sm font-black text-white shadow-sm hover:bg-red-700 disabled:opacity-60"
      aria-label="Enviar alerta de emergência SOS"
    >
      {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <AlertTriangle className="h-5 w-5" />}
      {busy ? "A enviar alerta SOS…" : "EMERGÊNCIA — SOS"}
    </button>
  );
}
