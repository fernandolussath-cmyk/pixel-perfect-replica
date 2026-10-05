import { createFileRoute } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { ChatInbox } from "@/components/chat";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { useSession } from "@/hooks/use-session";

export const Route = createFileRoute("/mensagens")({
  head: () => ({
    meta: [
      { title: "Mensagens — Bazar do Bié" },
      { name: "description", content: "Conversa com vendedores, prestadores de serviços e motoristas do Bazar do Bié." },
    ],
  }),
  component: MessagesPage,
});

function MessagesPage() {
  const { user, loading } = useSession();

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
        <div className="flex items-center gap-3">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">
            <MessageCircle className="h-6 w-6" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-black">Mensagens</h1>
            <p className="text-sm text-muted-foreground">Fala diretamente com vendedores, prestadores e motoristas.</p>
          </div>
        </div>
        {!loading && !user ? (
          <div className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Inicia sessão para ver e responder às tuas conversas.
          </div>
        ) : (
          <ChatInbox />
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
