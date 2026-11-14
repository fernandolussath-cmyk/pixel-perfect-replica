import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { ShieldCheck, RefreshCw } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";
import { SafetyPublicDetails } from "@/components/safety-card";
import { verifySafetyCard } from "@/lib/safety-card.functions";
import { NOINDEX } from "@/lib/seo";

const verificationOptions = (token: string) =>
  queryOptions({
    queryKey: ["safety-verification", token],
    queryFn: () => verifySafetyCard({ data: { token } }),
    staleTime: 0,
    refetchInterval: 15_000,
  });

export const Route = createFileRoute("/bazar-seguro_/verificar/$token")({
  loader: ({ params, context }) =>
    context.queryClient.ensureQueryData(verificationOptions(params.token)),
  head: () => ({
    meta: [
      { title: "Verificar cartão Bazar Seguro — Bazar do Bié" },
      { name: "description", content: "Validação de identificação digital Bazar Seguro." },
      { property: "og:title", content: "Verificação Bazar Seguro — Bazar do Bié" },
      { property: "og:description", content: "Validação de identificação digital Bazar Seguro." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "referrer", content: "no-referrer" },
      NOINDEX,
    ],
  }),
  component: VerifyCard,
  errorComponent: ({ error, reset }) => (
    <main className="mx-auto max-w-xl space-y-4 p-6">
      <h1 className="text-xl font-bold">Verificação indisponível</h1>
      <p role="alert">{error instanceof Error ? error.message : "Tenta novamente."}</p>
      <Button onClick={reset}>Tentar novamente</Button>
    </main>
  ),
});

function VerifyCard() {
  const { token } = Route.useParams();
  const query = useSuspenseQuery(verificationOptions(token));
  const card = query.data;
  return (
    <>
      <SiteHeader showSearch={false} />
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-10 pb-24">
        <div className="flex items-center gap-3">
          <ShieldCheck className="h-10 w-10 text-primary" />
          <div>
            <h1 className="font-display text-2xl font-bold">Bazar Seguro</h1>
            <p className="text-muted-foreground">Verificação do cartão</p>
          </div>
        </div>
        <div className="border-y border-border py-5">
          <p className="text-xs text-muted-foreground">Estado confirmado</p>
          <p
            role="status"
            className={`mt-1 text-2xl font-bold ${card.status === "ACTIVO" ? "text-primary" : "text-destructive"}`}
          >
            {card.status}
          </p>
        </div>
        {query.isRefetchError ? (
          <p role="alert" className="text-destructive">
            Não foi possível actualizar. O estado apresentado é da última consulta.
          </p>
        ) : null}
        {card.status !== "NÃO ENCONTRADO" && <SafetyPublicDetails card={card} />}
        <Button variant="outline" onClick={() => void query.refetch()} disabled={query.isFetching}>
          <RefreshCw /> Verificar novamente
        </Button>
      </main>
      <SiteFooter />
    </>
  );
}
