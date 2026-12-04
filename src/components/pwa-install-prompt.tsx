import { useEffect, useState } from "react";
import { Download, Smartphone, X } from "lucide-react";

const DISMISS_KEY = "bazar-pwa-install-dismissed-until";
const DISMISS_DAYS = 7;

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

function isAppInstalled() {
  if (typeof window === "undefined") return true;
  const standalone = window.matchMedia("(display-mode: standalone)").matches;
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return standalone || iosStandalone;
}

export function PWAInstallPrompt() {
  const [visible, setVisible] = useState(false);
  const [installEvent, setInstallEvent] = useState<InstallPromptEvent | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    if (isAppInstalled()) return;

    const ua = navigator.userAgent;
    setIsIOS(/iphone|ipad|ipod/i.test(ua));
    const dismissedUntil = Number(localStorage.getItem(DISMISS_KEY) || 0);
    if (dismissedUntil > Date.now()) return;

    const timer = window.setTimeout(() => setVisible(true), 1200);
    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPromptEvent);
      setVisible(true);
    };
    const handleInstalled = () => {
      setVisible(false);
      setInstallEvent(null);
      setShowHelp(false);
      localStorage.removeItem(DISMISS_KEY);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  function dismiss() {
    localStorage.setItem(DISMISS_KEY, String(Date.now() + DISMISS_DAYS * 24 * 60 * 60 * 1000));
    setVisible(false);
    setShowHelp(false);
  }

  async function install() {
    if (!installEvent) {
      setShowHelp(true);
      return;
    }
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === "accepted") {
      setVisible(false);
      setInstallEvent(null);
    } else {
      setInstallEvent(null);
      setShowHelp(true);
    }
  }

  if (!visible) return null;

  return (
    <aside
      role="dialog"
      aria-label="Instalar aplicação Bazar do Bié"
      className="fixed inset-x-3 bottom-[5.8rem] z-[60] mx-auto max-w-md rounded-2xl border border-primary/20 bg-background p-4 shadow-2xl sm:bottom-5"
    >
      <div className="flex items-start gap-3">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <Smartphone className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="pr-5 text-sm font-bold text-foreground">Instale o Bazar do Bié</p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Tenha a plataforma no ecrã inicial e aceda mais rapidamente, como numa aplicação.
          </p>
        </div>
        <button type="button" onClick={dismiss} aria-label="Suspender aviso de instalação" className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>

      {showHelp && (
        <p className="mt-3 rounded-xl bg-muted px-3 py-2.5 text-xs leading-relaxed text-foreground">
          {isIOS
            ? "No Safari, toque em Partilhar e escolha «Adicionar ao ecrã principal»."
            : "No menu do navegador (⋮), escolha «Instalar aplicação» ou «Adicionar ao ecrã inicial»."}
        </p>
      )}

      <div className="mt-3 flex items-center gap-2">
        <button type="button" onClick={install} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground transition hover:opacity-90">
          <Download className="h-4 w-4" />
          Instalar aplicação
        </button>
        <button type="button" onClick={dismiss} className="rounded-xl border border-border px-3 py-2.5 text-sm font-semibold text-muted-foreground hover:bg-muted">
          Suspender
        </button>
      </div>
    </aside>
  );
}
