import { createFileRoute, Link } from "@tanstack/react-router";
import { CheckCircle2 } from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

export const Route = createFileRoute("/pagamento/sucesso")({
  head: () => ({
    meta: [
      { title: "Pagamento recebido — Bazar do Bié" },
      { name: "description", content: "O seu pagamento online foi recebido com sucesso." },
      { property: "og:title", content: "Pagamento recebido — Bazar do Bié" },
      { property: "og:description", content: "O seu pagamento online foi recebido com sucesso." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PaymentSuccessPage,
});

function PaymentSuccessPage() {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto flex max-w-xl flex-col items-center px-4 py-16 text-center">
        <CheckCircle2 className="h-14 w-14 text-primary" />
        <h1 className="mt-4 font-display text-2xl font-black">Pagamento recebido!</h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          O seu pagamento online foi processado com sucesso. O vendedor foi notificado e irá
          contactá-lo para combinar a entrega num local público. Guarde o comprovativo do Stripe.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex items-center justify-center rounded-xl bg-primary px-5 py-3 text-sm font-bold text-primary-foreground"
        >
          Voltar ao início
        </Link>
      </main>
      <SiteFooter />
    </div>
  );
}
