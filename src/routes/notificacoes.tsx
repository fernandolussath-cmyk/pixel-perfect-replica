import { createFileRoute } from "@tanstack/react-router";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { usePush } from "@/hooks/use-push";
import { useSession } from "@/hooks/use-session";
import { sendTestPush } from "@/lib/push.functions";

export const Route = createFileRoute("/notificacoes")({
  head: () => ({
    meta: [
      { title: "Notificações — Bazar do Bié" },
      { name: "description", content: "Ativa as notificações do Bazar do Bié neste dispositivo." },
      { property: "og:title", content: "Notificações — Bazar do Bié" },
      { property: "og:description", content: "Recebe avisos de pedidos, mensagens e corridas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: NotificationsPage,
});

const LABELS = {
  loading: "A verificar…",
  unsupported: "Não suportadas neste navegador",
  denied: "Bloqueadas pelo navegador",
  off: "Não ativadas",
  on: "Ativas neste dispositivo",
} as const;

function NotificationsPage() {
  const { user } = useSession();
  const { state, busy, enable, disable } = usePush();
  const test = useServerFn(sendTestPush);
  const run = (fn: () => Promise<unknown>) => fn().catch((e) => toast.error(e instanceof Error ? e.message : "Erro"));

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-xl space-y-4 px-4 py-6">
        <div className="flex items-center gap-3">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary"><Bell className="h-6 w-6" /></div>
          <div>
            <h1 className="font-display text-2xl font-black">Notificações</h1>
            <p className="text-sm text-muted-foreground">Pedidos, mensagens e corridas, mesmo com o site fechado.</p>
          </div>
        </div>
        <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
          <p className="text-sm">Estado: <strong>{LABELS[state]}</strong></p>
          <p className="text-xs text-muted-foreground">
            É preciso permitir notificações no navegador. Funciona com internet, em navegadores modernos. No iPhone, adiciona primeiro o site ao ecrã principal.
          </p>
          {!user ? (
            <p className="text-sm text-muted-foreground">Inicia sessão para ativar as notificações.</p>
          ) : state === "on" ? (
            <div className="flex flex-wrap gap-2">
              <button disabled={busy} onClick={() => run(async () => { const r = await test(); toast.success(r.sent ? "Notificação de teste enviada." : "Nenhum dispositivo recebeu o teste."); })} className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">Enviar teste</button>
              <button disabled={busy} onClick={() => run(disable)} className="rounded-xl border border-border px-4 py-2 text-sm font-bold">Desativar</button>
            </div>
          ) : state === "off" ? (
            <button disabled={busy} onClick={() => run(async () => { await enable(); toast.success("Notificações ativadas."); })} className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">Ativar notificações</button>
          ) : state === "denied" ? (
            <p className="text-sm text-muted-foreground">Desbloqueia as notificações nas definições do site (ícone do cadeado) e recarrega a página.</p>
          ) : null}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
