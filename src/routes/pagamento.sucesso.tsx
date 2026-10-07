import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { NOINDEX } from "@/lib/seo";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { getCheckoutStatus } from "@/lib/stripe.functions";
import { formatKz } from "@/lib/format";

export const Route = createFileRoute("/pagamento/sucesso")({
  validateSearch: z.object({ session_id: z.string().optional() }),
  head: () => ({ meta: [{ title: "Estado do pagamento — Bazar do Bié" }, NOINDEX] }),
  component: PaymentResultPage,
});

function PaymentResultPage() {
  const { session_id } = Route.useSearch();
  const fetchStatus = useServerFn(getCheckoutStatus);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["checkout-status", session_id],
    enabled: !!session_id,
    queryFn: () => fetchStatus({ data: { sessionId: session_id! } }),
    // Webhook confirmation can take a few seconds; poll while pending.
    refetchInterval: (q) => (q.state.data?.status === "pending" ? 3000 : false),
  });

  const status = !session_id ? "not_found" : isError ? "error" : data?.status ?? (isLoading ? "pending" : "not_found");
  const view =
    status === "paid"
      ? { Icon: CheckCircle2, cls: "text-primary", title: "Pagamento confirmado", text: "O pagamento foi confirmado pelo servidor. O vendedor foi notificado e irá contactá-lo para combinar a entrega num local público." }
      : status === "pending"
        ? { Icon: Clock, cls: "text-muted-foreground", title: "Pagamento em confirmação…", text: "Estamos a aguardar a confirmação segura do pagamento. Não feche esta página nem pague novamente." }
        : status === "requires_review"
          ? { Icon: Clock, cls: "text-muted-foreground", title: "Pagamento recebido — em revisão", text: "O pagamento foi recebido, mas o pedido precisa de revisão pelo administrador. Será contactado." }
          : status === "expired" || status === "failed"
            ? { Icon: XCircle, cls: "text-destructive", title: status === "expired" ? "Pagamento cancelado ou expirado" : "Pagamento falhou", text: "Nenhum valor foi confirmado. Pode voltar ao produto e tentar novamente ou escolher outro método." }
            : { Icon: XCircle, cls: "text-destructive", title: "Pagamento não encontrado", text: "Não foi possível encontrar este pagamento. Se foi cobrado, contacte o Bazar do Bié." };

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto flex max-w-xl flex-col items-center px-4 py-16 text-center">
        <view.Icon className={`h-14 w-14 ${view.cls}`} />
        <h1 className="mt-4 font-display text-2xl font-black">{view.title}</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">{view.text}</p>
        {data && "totalKz" in data && status === "paid" && (
          <p className="mt-3 text-sm font-semibold">Valor do pedido: {formatKz(data.totalKz ?? 0)}</p>
        )}
        <Link to="/" className="mt-6 inline-flex items-center justify-center rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground">
          Voltar ao início
        </Link>
      </main>
      <SiteFooter />
    </div>
  );
}
