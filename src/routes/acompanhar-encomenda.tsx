import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { ArrowLeft, PackageCheck, Search, Clock3, CheckCircle2 } from "lucide-react";
import { trackPublicOrder } from "@/lib/seller.functions";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";

export const Route = createFileRoute("/acompanhar-encomenda")({
  head: () => ({
    meta: [
      { title: "Acompanhar encomenda — Bazar do Bié" },
      { name: "description", content: "Consulta o estado da tua encomenda no Bazar do Bié usando o código e o telefone da compra." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TrackOrderPage,
});

const statusLabels: Record<string, string> = {
  active: "A aguardar confirmação do vendedor",
  confirmed: "Encomenda confirmada",
  preparing: "Em preparação",
  shipped: "Enviada",
  delivered: "Entregue",
  refused: "Recusada pelo vendedor",
  cancelled: "Cancelada",
  expired: "Reserva expirada",
  expired_sold: "Reserva concluída automaticamente",
};

function TrackOrderPage() {
  const trackOrder = useServerFn(trackPublicOrder);
  const [trackingCode, setTrackingCode] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [order, setOrder] = useState<Awaited<ReturnType<typeof trackOrder>> | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setOrder(null);
    try {
      const result = await trackOrder({
        data: {
          trackingCode: trackingCode.replace(/[\s-]/g, "").toUpperCase(),
          buyerPhone,
        },
      });
      setOrder(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível consultar a encomenda.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SiteHeader />
      <main className="mx-auto max-w-2xl space-y-6 px-3 pb-20 pt-6 sm:px-5">
        <div className="flex items-center gap-3">
          <Link to="/" aria-label="Voltar ao início" className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="font-display text-2xl font-black">Acompanhar encomenda</h1>
            <p className="text-sm text-muted-foreground">Consulta sem criar conta.</p>
          </div>
        </div>

        <section className="rounded-2xl border border-border bg-card p-5 sm:p-6">
          <div className="mb-4 flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary"><PackageCheck className="h-5 w-5" /></span>
            <div>
              <h2 className="font-display text-lg font-bold">Dados da encomenda</h2>
              <p className="text-sm text-muted-foreground">Introduz o código recebido após a compra e o mesmo telefone usado no checkout.</p>
            </div>
          </div>
          <form onSubmit={onSubmit} className="space-y-4">
            <label className="block space-y-1.5 text-sm font-semibold">
              Código de acompanhamento
              <input
                required
                value={trackingCode}
                onChange={(event) => setTrackingCode(event.target.value.toUpperCase())}
                placeholder="Ex.: 1A2B3C4D5E6F7890"
                autoComplete="off"
                maxLength={20}
                className="h-12 w-full rounded-xl border border-border bg-background px-3 font-mono tracking-wider outline-none focus:border-primary"
              />
            </label>
            <label className="block space-y-1.5 text-sm font-semibold">
              Telefone usado na compra
              <input
                required
                type="tel"
                value={buyerPhone}
                onChange={(event) => setBuyerPhone(event.target.value)}
                placeholder="Número de telefone"
                autoComplete="tel"
                className="h-12 w-full rounded-xl border border-border bg-background px-3 outline-none focus:border-primary"
              />
            </label>
            {error && <p role="alert" className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
            <button disabled={loading} type="submit" className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-primary-foreground disabled:opacity-60">
              <Search className="h-4 w-4" />{loading ? "A consultar…" : "Consultar encomenda"}
            </button>
          </form>
        </section>

        {order && (
          <section className="space-y-5 rounded-2xl border border-primary/25 bg-card p-5 sm:p-6">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Encomenda encontrada</p>
              <h2 className="mt-1 font-display text-xl font-black">{order.productName}</h2>
              <p className="mt-1 font-mono text-sm tracking-widest text-muted-foreground">{order.trackingCode}</p>
            </div>
            <div className="rounded-xl bg-primary/10 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Estado actual</p>
              <p className="mt-1 text-lg font-bold">{statusLabels[order.status] ?? order.status}</p>
            </div>
            <div>
              <h3 className="mb-3 font-display font-bold">Histórico da encomenda</h3>
              <ol className="space-y-4">
                {order.history.map((entry: { status: string; createdAt: string }, index: number) => (
                  <li key={index} className="flex gap-3">
                    <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                      {index === order.history.length - 1 ? <CheckCircle2 className="h-4 w-4" /> : <Clock3 className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">{statusLabels[entry.status] ?? entry.status}</p>
                      <p className="text-xs text-muted-foreground">{new Date(entry.createdAt).toLocaleString("pt-AO")}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
