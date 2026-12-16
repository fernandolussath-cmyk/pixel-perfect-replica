import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, ImageOff, MapPin, Truck } from "lucide-react";
import { useSignedImageUrls } from "@/lib/images";
import { firstImage, productDiscountPercent, type ProductListItem } from "@/lib/queries";
import { formatKz, PRODUCT_STATUS_LABEL } from "@/lib/format";

function ProductCardImage({ url, alt, priority }: { url: string | null; alt: string; priority: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [nearViewport, setNearViewport] = useState(priority);

  useEffect(() => {
    const element = containerRef.current;
    if (!element || nearViewport) return;
    if (typeof IntersectionObserver === "undefined") {
      setNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) {
        setNearViewport(true);
        observer.disconnect();
      }
    }, { rootMargin: "350px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [nearViewport]);


  return (
    <div ref={containerRef} className="flex h-full w-full items-center justify-center overflow-hidden rounded-xl bg-white dark:bg-slate-900">
      {url && nearViewport ? (
        <img src={url} alt={alt} loading={priority ? "eager" : "lazy"} decoding="async" fetchPriority={priority ? "high" : "auto"} className="h-full w-full object-contain p-1 transition duration-150" />
      ) : (
        <div className="grid h-full w-full place-items-center bg-slate-100 text-slate-400 dark:bg-slate-800" aria-label="A carregar fotografia">
          <ImageOff className="h-6 w-6" />
        </div>
      )}
    </div>
  );
}

export function ProductGrid({ products, initialSignedUrls }: { products: ProductListItem[]; initialSignedUrls?: Record<string, string> }) {
  // Sign all image paths in one Storage request instead of one request per product card.
  const imagePaths = products.map(firstImage).filter((path): path is string => !!path);
  const { data: signedUrls } = useSignedImageUrls(imagePaths, initialSignedUrls);

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
      {products.map((p, index) => {
        const path = firstImage(p);
        const hasDiscount = !!p.original_price && p.original_price > p.price;
        const expressEligible = p.delivery_scope !== "unconfigured";
        return (
          <Link
            key={p.id}
            to="/produto/$id"
            params={{ id: p.id }}
            className="group min-w-0 overflow-hidden rounded-2xl border border-slate-200/90 bg-white text-slate-900 shadow-sm transition-colors duration-150 hover:border-slate-300 dark:border-slate-700 dark:bg-card dark:text-foreground dark:shadow-sm"
          >
            <div className="relative aspect-square overflow-hidden bg-[#f3f5f8] p-2 sm:p-2.5 dark:bg-slate-800">
              <ProductCardImage url={path ? signedUrls?.[path] ?? null : null} alt={p.name} priority={index < 4} />
              {p.status === "vendido" && (
                <span className="absolute left-2 top-2 rounded-full border border-slate-200 bg-white/95 px-2 py-1 text-[10px] font-bold text-slate-700 shadow-sm dark:border-slate-600 dark:bg-slate-800/95 dark:text-slate-100">
                  {PRODUCT_STATUS_LABEL["vendido"]}
                </span>
              )}
              {p.is_demo && (
                <span className="absolute right-2 top-2 rounded-full bg-rose-600 px-2 py-1 text-[10px] font-bold text-white shadow-sm">DEMO</span>
              )}
              {!p.is_demo && p.status !== "vendido" && (
                <span className="absolute right-2 top-2 rounded-full border border-amber-300/80 bg-amber-50/95 px-2 py-1 text-[10px] font-bold text-amber-800 shadow-sm dark:border-amber-700 dark:bg-amber-950/90 dark:text-amber-200">
                  {p.condition === "novo" ? "Novo" : "Usado"}
                </span>
              )}
              {p.categories?.name && (
                <span className="absolute bottom-2 left-2 max-w-[75%] truncate rounded-full bg-slate-900/85 px-2 py-1 text-[10px] font-semibold text-white shadow-sm">{p.categories.name}</span>
              )}
            </div>
            <div className="flex min-h-[150px] flex-col p-2.5 sm:min-h-[166px] sm:p-3.5">
              <p className="line-clamp-2 min-h-9 text-[13px] font-semibold leading-[1.15rem] tracking-[-0.01em] text-slate-900 dark:text-foreground sm:text-[14px]">{p.name}</p>
              {hasDiscount && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="text-slate-400 line-through dark:text-slate-500">{formatKz(p.original_price!)}</span>
                  <span className="rounded-full bg-rose-100 px-1.5 py-0.5 font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">-{productDiscountPercent(p.original_price, p.price)}%</span>
                </div>
              )}
              <p className="mt-1.5 font-display text-[20px] font-extrabold leading-tight tracking-[-0.025em] text-slate-900 dark:text-foreground sm:text-[23px]">{formatKz(p.price)}</p>
              {p.sold_count > 0 && (
                <p className="mt-1 text-[10px] text-slate-500 dark:text-muted-foreground">{p.sold_count} {p.sold_count === 1 ? "vendido" : "vendidos"}</p>
              )}
              {expressEligible && (
                <p className="mt-2 flex items-center gap-1.5 rounded-md bg-rose-50 px-2 py-1 text-[10px] font-semibold text-rose-700 dark:bg-rose-950/35 dark:text-rose-300">
                  <Truck className="h-3.5 w-3.5 shrink-0" />Entrega pelo Bazar Express
                </p>
              )}
              <div className="mt-auto flex items-center gap-1.5 pt-2.5 text-[10px] font-medium text-slate-500 dark:text-muted-foreground sm:text-xs">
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
