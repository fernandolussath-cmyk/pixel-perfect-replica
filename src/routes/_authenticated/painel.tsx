import { createFileRoute, Link } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/painel")({
  head: () => ({ meta: [{ title: "Painel — Bazar do Bié" }, { name: "robots", content: "noindex" }] }),
  component: () => (
    <div className="min-h-screen bg-background px-4 py-10 text-center">
      <h1 className="font-display text-xl font-black">Painel em construção</h1>
      <p className="mt-2 text-sm text-muted-foreground">Esta área ainda está a ser concluída.</p>
      <Link to="/" className="mt-4 inline-block text-primary">Voltar ao início</Link>
    </div>
  ),
});
