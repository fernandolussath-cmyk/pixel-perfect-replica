import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { removePushSubscription, savePushSubscription } from "@/lib/push.functions";
import { useSession } from "@/hooks/use-session";

// Public VAPID key (safe to ship). The private key lives only in server secrets.
export const VAPID_PUBLIC_KEY =
  "BDn6YOleA4XrqKV9uxqD0crc3bUMLg_z9VgvLew--B5kmxf_00iMMKU_IMjZZPfu3vBi1SrflVG-FrDqql47EJw";

export type PushState = "loading" | "unsupported" | "denied" | "off" | "on";

function b64ToUint8(base64: string) {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export function isPushSupported() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

async function getRegistration() {
  return (await navigator.serviceWorker.getRegistration("/")) ?? navigator.serviceWorker.register("/sw.js", { scope: "/" });
}

export function usePush() {
  const { user } = useSession();
  const save = useServerFn(savePushSubscription);
  const remove = useServerFn(removePushSubscription);
  const [state, setState] = useState<PushState>("loading");
  const [busy, setBusy] = useState(false);

  const sync = useCallback(async (sub: PushSubscription) => {
    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.['p256dh'] || !json.keys?.['auth']) return;
    await save({ data: { endpoint: json.endpoint, p256dh: json.keys['p256dh'], auth: json.keys['auth'], userAgent: navigator.userAgent.slice(0, 400) } });
  }, [save]);

  const refresh = useCallback(async () => {
    if (!isPushSupported()) return setState("unsupported");
    if (Notification.permission === "denied") return setState("denied");
    const reg = await navigator.serviceWorker.getRegistration("/");
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    setState(sub && Notification.permission === "granted" ? "on" : "off");
    // Keep the server copy fresh (handles rotated subscriptions / account switches).
    if (sub && user) sync(sub).catch(() => {});
  }, [user, sync]);

  useEffect(() => { void refresh(); }, [refresh]);

  const enable = useCallback(async () => {
    if (!isPushSupported()) { setState("unsupported"); throw new Error("Este navegador não suporta notificações push."); }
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
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(VAPID_PUBLIC_KEY) });
      await sync(sub);
      setState("on");
    } finally { setBusy(false); }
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
    } finally { setBusy(false); }
  }, [remove]);

  return { state, busy, enable, disable, refresh };
}
