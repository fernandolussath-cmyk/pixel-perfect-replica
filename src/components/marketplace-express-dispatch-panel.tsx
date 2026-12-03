import { BuyerContactDetails } from "@/components/buyer-contact-details";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { PackageCheck, Truck, XCircle } from "lucide-react";
import { toast } from "sonner";
import { formatDateTime, formatKz } from "@/lib/format";
import { getAdminMarketplaceExpressOrders, updateMarketplaceExpressStatus } from "@/lib/express-marketplace.functions";

export function MarketplaceExpressDispatchPanel() {
  const qc = useQueryClient();
  const [busyId, setBusyId] = useState("");
  const getOrders = useServerFn(getAdminMarketplaceExpressOrders);
  const updateStatus = useServerFn(updateMarketplaceExpressStatus);
  const query = useQuery({
    queryKey: ["admin-marketplace-express-orders"],
    queryFn: () => getOrders(),
    refetchInterval: 20000,
  });

  async function finish(id: string, status: "delivered" | "refused") {
    const note = window.prompt(
      status === "delivered" ? "Observação da entrega (opcional):" : "Motivo da recusa/devolução:",
      "",
    ) ?? "";
    if (status === "refused" && !note.trim()) {
      toast.error("Indica o motivo da recusa.");
      return;
    }
    setBusyId(id);
    try {
      await updateStatus({ data: { reservationId: id, status, note } });
      await qc.invalidateQueries({ queryKey: ["admin-marketplace-express-orders"] });
      toast.success(status === "delivered" ? "Entrega confirmada. A comissão do afiliado foi disponibilizada, quando aplicável." : "Recusa registada. A comissão de afiliado foi anulada, quando aplicável.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível actualizar a encomenda.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <section className="mt-5 space-y-4 rounded-2xl border border-primary/25 bg-card p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><Truck className="h-5 w-5"/></span>
        <div>
          <h2 className="font-display text-xl font-black">Entregas do Marketplace · Bazar Express</h2>
          <p className="text-sm text-muted-foreground">Encomendas preparadas pelo vendedor e entregues ao fluxo operacional do Bazar Express. Regista aqui a conclusão da entrega.</p>
        </div>
      </div>
      {query.isLoading ? <p className="text-sm text-muted-foreground">A carregar encomendas…</p> : query.isError ? (
        <p className="rounded-xl bg-destructive/10 p-3 text-sm text-destructive">Não foi possível carregar as encomendas. Actualiza o painel.</p>
      ) : !(query.data ?? []).length ? (
        <p className="rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">Não existem encomendas pendentes de conclusão pelo Bazar Express.</p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {(query.data ?? []).map((row: any) => (
            <article key={row.id} className="space-y-3 rounded-xl border border-border p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="font-bold">{row.products?.name || "Produto"}</h3>
                  <p className="text-xs text-muted-foreground">{formatDateTime(row.created_at)} · {row.sellers?.store_name || row.sellers?.full_name || "Vendedor"}</p>
                </div>
                <span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold">{row.status === "shipped" ? "Entregue ao Express" : row.status === "preparing" ? "Em preparação" : "Confirmada"}</span>
              </div>
              <div className="grid gap-2 rounded-xl bg-secondary/50 p-3 text-sm sm:grid-cols-2">
                <p><span className="text-muted-foreground">Comprador: </span><strong>{row.buyer_name}</strong></p>
                <BuyerContactDetails contact={row} />
                <p><span className="text-muted-foreground">Quantidade: </span>{row.requested_quantity}</p>
                <p><span className="text-muted-foreground">Total: </span>{formatKz(Number(row.unit_price_snapshot || 0) * Number(row.requested_quantity || 1) + Number(row.delivery_fee_snapshot || 0))}</p>
                <p className="sm:col-span-2"><span className="text-muted-foreground">Destino: </span>{row.buyer_address}</p>
                <p className="sm:col-span-2"><span className="text-muted-foreground">Referências: </span>{row.public_landmarks || "—"}</p>
                <p className="sm:col-span-2"><span className="text-muted-foreground">Código de acompanhamento: </span><strong className="font-mono">{row.tracking_code}</strong></p>
              </div>
              {row.status === "shipped" ? (
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" disabled={busyId === row.id} onClick={() => void finish(row.id, "delivered")} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground"><PackageCheck className="h-4 w-4"/>Confirmar entrega</button>
                  <button type="button" disabled={busyId === row.id} onClick={() => void finish(row.id, "refused")} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-semibold text-destructive"><XCircle className="h-4 w-4"/>Registar recusa</button>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">O vendedor ainda não concluiu a preparação e a passagem ao Bazar Express.</p>
              )}
            </article>
          ))}
        </div>
      )}
      <p className="text-xs leading-5 text-muted-foreground">Este painel controla estados de entrega. Não atribui estafetas, calcula rotas, recolhe dinheiro nem substitui o registo de caixa e a reconciliação financeira do Bazar Express.</p>
    </section>
  );
}
