import { Link } from "@tanstack/react-router";
import { ArrowUpRight, ImageOff, MapPin, Truck } from "lucide-react";
import { useSignedImageUrls } from "@/lib/images";
import { firstImage, productDiscountPercent, type ProductListItem } from "@/lib/queries";
import { formatKz, PRODUCT_STATUS_LABEL } from "@/lib/format";

export function ProductGrid({ products }: { products: ProductListItem[] }) {
  const paths = products.map(firstImage).filter(Boolean) as string[];
  const { data: urls } = useSignedImageUrls(paths);
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
      {products.map((p) => {
        const path = firstImage(p);
        const url = path ? urls?.[path] : null;
        return (
          <Link
            key={p.id}
            to="/produto/$id"
            params={{ id: p.id }}
            className="group min-w-0 overflow-hidden rounded-[1.35rem] border border-slate-200/90 bg-white text-slate-900 shadow-[0_5px_18px_rgba(15,23,42,0.055)] dark:border-slate-700 dark:bg-card dark:text-foreground dark:shadow-[0_5px_18px_rgba(0,0,0,0.22)] transition duration-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_12px_28px_rgba(15,23,42,0.10)] dark:hover:border-slate-600 dark:hover:shadow-[0_12px_28px_rgba(0,0,0,0.32)]"
          >
            <div className="relative aspect-square overflow-hidden bg-[#f3f5f8] p-2.5 sm:p-3 dark:bg-slate-800">
              <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-lg bg-white dark:bg-slate-900">
                {url ? (
                  <img
                    src={url}
                    alt={p.name}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-contain p-1.5 transition duration-300 group-hover:scale-[1.025]"
                  />
                ) : (
                  <div className="grid h-full place-items-center text-slate-400">
                    <ImageOff className="h-6 w-6" />
                  </div>
                )}
              </div>
              {p.status === "vendido" && (
                <span className="absolute left-3 top-3 rounded-full border border-slate-200 bg-white/95 px-2.5 py-1 text-[10px] font-bold text-slate-700 shadow-sm dark:border-slate-600 dark:bg-slate-800/95 dark:text-slate-100">
                  {PRODUCT_STATUS_LABEL["vendido"]}
                </span>
              )}
              {p.is_demo && (
                <span className="absolute right-3 top-3 rounded-full bg-rose-600 px-2.5 py-1 text-[10px] font-bold text-white shadow-sm">
                  DEMO
                </span>
              )}
              {!p.is_demo && p.status !== "vendido" && (
                <span className="absolute right-3 top-3 rounded-full border border-amber-300/80 bg-amber-50/95 px-2.5 py-1 text-[10px] font-bold text-amber-800 shadow-sm dark:border-amber-700 dark:bg-amber-950/90 dark:text-amber-200">
                  {p.condition === "novo" ? "Novo" : "Usado"}
                </span>
              )}
              {p.categories?.name && (
                <span className="absolute bottom-3 left-3 max-w-[75%] truncate rounded-full bg-slate-900/85 px-2.5 py-1 text-[10px] font-semibold text-white shadow-sm">
                  {p.categories.name}
                </span>
              )}
            </div>
            <div className="flex min-h-[118px] flex-col p-3 sm:min-h-[132px] sm:p-4">
              <p className="line-clamp-2 min-h-10 text-[14px] font-semibold leading-5 tracking-[-0.01em] text-slate-900 dark:text-foreground sm:text-[15px]">
                {p.name}
              </p>
              <div className="mt-2 space-y-1">
                {p.original_price && p.original_price > p.price && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    <span className="text-slate-400 line-through dark:text-slate-500">{formatKz(p.original_price)}</span>
                    <span className="rounded-full bg-rose-100 px-1.5 py-0.5 font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">{productDiscountPercent(p.original_price, p.price)}% desconto</span>
                  </div>
                )}
                <p className="font-display text-[19px] font-extrabold leading-tight tracking-[-0.025em] text-slate-900 dark:text-foreground sm:text-[22px]">
                  {formatKz(p.price)}
                </p>
                {p.delivery_scope === "unconfigured" ? (
                  <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">Entrega a negociar com o vendedor</p>
                ) : Number(p.delivery_fee || 0) > 0 ? (
                  <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                    Entrega na área do vendedor: {formatKz(Number(p.delivery_fee))} por encomenda
                  </p>
                ) : (
                  <p className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">Entrega gratuita na área definida pelo vendedor</p>
                )}
                <p className="flex items-center gap-1 text-[10px] font-semibold text-sky-700 dark:text-sky-300"><Truck className="h-3 w-3 shrink-0"/>Entrega coordenada pelo Bazar do Bié Express</p>
                {p.sold_count > 0 && <p className="text-[10px] text-slate-500 dark:text-muted-foreground">{p.sold_count} vendidos</p>}
                <p className="text-[10px] font-semibold text-slate-500 dark:text-muted-foreground">Pagamento no acto da entrega</p>
              </div>
              <div className="mt-auto flex items-center gap-1.5 pt-3 text-[11px] font-medium text-slate-500 dark:text-muted-foreground sm:text-xs">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400 dark:text-slate-500" />
                <span className="truncate">{p.location || p.sellers?.municipality || "Bié"}</span>
              </div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}

const STATUS_STYLE: Record<string, string> = {
  pendente: "bg-amber/20 text-amber",
  aprovado: "bg-mint/20 text-mint",
  pago: "bg-mint/20 text-mint",
  confirmado: "bg-mint/20 text-mint",
  ativa: "bg-mint/20 text-mint",
  em_analise: "bg-primary/20 text-primary",
  rejeitado: "bg-destructive/20 text-destructive",
  suspenso: "bg-destructive/20 text-destructive",
  bloqueada: "bg-destructive/20 text-destructive",
  vendido: "bg-secondary text-foreground",
};

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return (
    <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[status] ?? "bg-secondary"}`}>
      {label ?? status}
    </span>
  );
}

export function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-black">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-card/40 p-6 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}
