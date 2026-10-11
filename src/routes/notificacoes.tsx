import { createFileRoute } from "@tanstack/react-router";
import { NOINDEX } from "@/lib/seo";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { usePush } from "@/hooks/use-push";
import { useSession } from "@/hooks/use-session";
import { sendTestPush } from "@/lib/push.functions";

export const Route = createFileRoute("/notificacoes")({
  head: () => ({ meta: [{ title: "Notificações — Bazar do Bié" }, NOINDEX] }),

  component: NotificationsPage,
});

const LABELS = {
  loading: "A verificar…",
  unsupported: "Não disponíveis neste navegador ou modo",
  install_required: "É necessário adicionar ao ecrã principal",
  in_app_browser: "Abra no navegador externo",
  denied: "Bloqueadas pelo navegador",
  off: "Não ativadas",
  on: "Ativas neste dispositivo",
  error: "Não foi possível verificar ou ativar",
} as const;

function NotificationsPage() {
  const { user } = useSession();
  const { state, busy, enable, disable, refresh } = usePush();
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
            As notificações push dependem do suporte do navegador, da permissão do utilizador e de uma ligação à internet. Alguns navegadores internos de outras aplicações não permitem receber notificações em segundo plano.
          </p>
          {state === "unsupported" && (
            <p className="rounded-xl border border-border bg-muted/50 p-3 text-sm text-muted-foreground">
              Este navegador ou modo de navegação não disponibiliza todas as funções necessárias para notificações push. Atualiza o navegador ou abre o Bazar do Bié no Chrome, Firefox ou Edge. Nenhum site consegue ativar notificações push nativas num navegador que não as suporta.
            </p>
          )}
          {state === "install_required" && (
            <p className="rounded-xl border border-border bg-muted/50 p-3 text-sm text-muted-foreground">
              No iPhone/iPad, abre o Bazar do Bié no Safari, toca em Partilhar e escolhe “Adicionar ao ecrã principal”. Depois, abre o Bazar através do novo ícone e ativa as notificações. Esta função exige iOS/iPadOS 16.4 ou superior.
            </p>
          )}
          {state === "in_app_browser" && (
            <p className="rounded-xl border border-border bg-muted/50 p-3 text-sm text-muted-foreground">
              Estás a usar o navegador interno de outra aplicação. Abre o menu do navegador e escolhe “Abrir no navegador” (Chrome, Safari ou Firefox); depois volta aqui para ativar as notificações.
            </p>
          )}
          {state === "error" && (
            <div className="rounded-xl border border-border bg-muted/50 p-3 text-sm text-muted-foreground">
              Houve uma falha ao verificar ou registar este dispositivo. Confirma a ligação à internet e tenta novamente.
              <div className="mt-2">
                <button disabled={busy} onClick={() => run(refresh)} className="rounded-lg border border-border bg-background px-3 py-2 text-xs font-bold text-foreground">Verificar novamente</button>
              </div>
            </div>
          )}
          {!user ? (
            <p className="text-sm text-muted-foreground">Inicia sessão para ativar as notificações.</p>
          ) : state === "on" ? (
            <div className="flex flex-wrap gap-2">
              <button disabled={busy} onClick={() => run(async () => { const r = await test(); if (!r.configured) toast.error("O servidor ainda não tem VAPID_PRIVATE_JWK configurado."); else if (r.sent) toast.success("Notificação de teste enviada."); else toast.error("O servidor não conseguiu enviar a notificação. Confirma a subscrição e a configuração do servidor."); })} className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">Enviar teste</button>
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
