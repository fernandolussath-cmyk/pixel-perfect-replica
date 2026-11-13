import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Printer, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { SafetyCard } from "@/components/safety-card";
import { getMySafetyCards } from "@/lib/safety-card.functions";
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
  const [printCode, setPrintCode] = useState("");
  function print(code: string) {
    setPrintCode(code);
    window.setTimeout(() => window.print(), 100);
  }
  return (
    <>
      <SiteHeader showSearch={false} />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 pb-24">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="flex items-center gap-2 font-display text-2xl font-bold">
            <ShieldCheck className="text-primary" /> Bazar Seguro
          </h1>
          <Button variant="outline" onClick={() => void cards.refetch()}>
            <RefreshCw /> Actualizar
          </Button>
        </div>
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
                  printTarget={printCode === card.public_code}
                />
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" onClick={() => print(card.public_code)}>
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
