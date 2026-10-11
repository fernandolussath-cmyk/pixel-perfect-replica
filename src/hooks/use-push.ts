import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { removePushSubscription, savePushSubscription } from "@/lib/push.functions";
import { useSession } from "@/hooks/use-session";

// Public VAPID key (safe to ship). The private key lives only in server secrets.
export const VAPID_PUBLIC_KEY =
  "BDn6YOleA4XrqKV9uxqD0crc3bUMLg_z9VgvLew--B5kmxf_00iMMKU_IMjZZPfu3vBi1SrflVG-FrDqql47EJw";

export type PushState =
  | "loading"
  | "unsupported"
  | "install_required"
  | "in_app_browser"
  | "denied"
  | "off"
  | "on"
  | "error";

function b64ToUint8(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function isIOSDevice() {
  const ua = navigator.userAgent || "";
  return /iPhone|iPad|iPod/i.test(ua) ||
    ((navigator as Navigator & { platform?: string }).platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isStandaloneApp() {
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true || window.matchMedia?.("(display-mode: standalone)").matches === true;
}

function getPushLimitation(): "unsupported" | "install_required" | "in_app_browser" | null {
  if (typeof window === "undefined" || typeof navigator === "undefined") return "unsupported";
  if (window.isSecureContext === false) return "unsupported";

  // Embedded browsers frequently disable or limit Web Push even when they can display pages.
  if (/FBAN|FBAV|Instagram|WhatsApp|Line\/|Twitter|TikTok|Snapchat|Telegram|LinkedInApp|MicroMessenger/i.test(navigator.userAgent)) {
    return "in_app_browser";
  }

  if (isIOSDevice() && !isStandaloneApp()) {
    const ua = navigator.userAgent || "";
    const match = ua.match(/(?:CPU (?:iPhone )?OS|iPhone OS)\s?(\d+)[_.](\d+)/i);
    // Web Push on iPhone/iPad requires iOS/iPadOS 16.4+ and launching the
    // website as an installed Home Screen web app.
    if (!match || Number(match[1]) < 16 || (Number(match[1]) === 16 && Number(match[2]) < 4)) {
      return "unsupported";
    }
    return "install_required";
  }

  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return "unsupported";
  }
  return null;
}

export function isPushSupported() {
  return getPushLimitation() === null;
}

async function getRegistration() {
  const existing = await navigator.serviceWorker.getRegistration("/");
  const registration = existing ?? await navigator.serviceWorker.register("/sw.js", {
    scope: "/",
    updateViaCache: "none",
  });
  // Refresh a stale worker when a browser has kept an older cached version.
  await registration.update().catch(() => {});
  return registration;
}

export function usePush() {
  const { user } = useSession();
  const save = useServerFn(savePushSubscription);
  const remove = useServerFn(removePushSubscription);
  const [state, setState] = useState<PushState>("loading");
  const [busy, setBusy] = useState(false);

  const sync = useCallback(async (sub: PushSubscription) => {
    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.["p256dh"] || !json.keys?.["auth"]) {
      throw new Error("O navegador não forneceu os dados necessários para registar este dispositivo.");
    }
    await save({
      data: {
        endpoint: json.endpoint,
        p256dh: json.keys["p256dh"],
        auth: json.keys["auth"],
        userAgent: navigator.userAgent.slice(0, 400),
      },
    });
  }, [save]);

  const refresh = useCallback(async () => {
    const limitation = getPushLimitation();
    if (limitation) {
      setState(limitation);
      return;
    }
    if (Notification.permission === "denied") {
      setState("denied");
      return;
    }

    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      setState(sub && Notification.permission === "granted" ? "on" : "off");
      // Keep the server copy fresh (handles rotated subscriptions / account switches).
      if (sub && user) sync(sub).catch((error) => console.warn("[push] não foi possível sincronizar a subscrição", error));
    } catch (error) {
      console.warn("[push] não foi possível verificar o suporte do navegador", error);
      setState("error");
    }
  }, [user, sync]);

  useEffect(() => { void refresh(); }, [refresh]);

  const enable = useCallback(async () => {
    const limitation = getPushLimitation();
    if (limitation) {
      setState(limitation);
      if (limitation === "install_required") {
        throw new Error("No iPhone/iPad, adiciona primeiro o Bazar do Bié ao ecrã principal e abre-o pelo ícone.");
      }
      if (limitation === "in_app_browser") {
        throw new Error("Abre o Bazar do Bié no navegador completo do telemóvel, fora do navegador interno desta aplicação.");
      }
      throw new Error("Este navegador ou contexto não disponibiliza notificações push. Abre o site num navegador actualizado e usa HTTPS.");
    }
    if (!user) throw new Error("Inicia sessão para ativar as notificações.");

    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        throw new Error("Permissão não concedida. Permite as notificações nas definições do navegador.");
      }
      const reg = await getRegistration();
      await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: b64ToUint8(VAPID_PUBLIC_KEY),
        });
      }
      await sync(sub);
      setState("on");
    } catch (error) {
      if (error instanceof Error && error.name === "NotSupportedError") {
        setState("unsupported");
        throw new Error("Este navegador não suporta notificações push neste modo. Experimenta abrir o site no Chrome, Firefox ou Edge actualizado.");
      }
      if (error instanceof Error && error.name === "NotAllowedError") {
        setState("denied");
        throw new Error("O navegador bloqueou as notificações. Permite-as nas definições do site e tenta novamente.");
      }
      setState("error");
      throw error;
    } finally {
      setBusy(false);
    }
  }, [user, sync]);

  const disable = useCallback(async () => {
    if (!isPushSupported()) return;
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        await remove({ data: { endpoint: sub.endpoint } }).catch(() => {});
        await sub.unsubscribe();
      }
      setState("off");
    } finally {
      setBusy(false);
    }
  }, [remove]);

  return { state, busy, enable, disable, refresh };
}
