import { Link } from "@tanstack/react-router";
import { ArrowUpRight, ImageOff, MapPin } from "lucide-react";
import { useSignedImageUrls } from "@/lib/images";
import { firstImage, sellerName, type ProductListItem } from "@/lib/queries";
import { formatKz, PRODUCT_STATUS_LABEL } from "@/lib/format";

export function ProductGrid({ products }: { products: ProductListItem[] }) {
  const paths = products.map(firstImage).filter(Boolean) as string[];
  const { data: urls } = useSignedImageUrls(paths);
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
      {products.map((p) => {
        const path = firstImage(p);
        const url = path ? urls?.[path] : null;
        return (
          <Link
            key={p.id}
            to="/produto/$id"
            params={{ id: p.id }}
            className="group min-w-0 overflow-hidden rounded-2xl border border-border/80 bg-card transition duration-200 hover:-translate-y-1 hover:border-primary/50 hover:shadow-xl hover:shadow-black/15"
          >
            <div className="relative aspect-square overflow-hidden bg-gradient-to-br from-secondary to-background">
              {url ? (
                <img
                  src={url}
                  alt={p.name}
                  loading="lazy"
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]"
                />
              ) : (
                <div className="grid h-full place-items-center text-muted-foreground">
                  <ImageOff className="h-7 w-7" />
                </div>
              )}
              <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/45 to-transparent" />
              {p.categories?.name && (
                <span className="absolute bottom-2 left-2 max-w-[70%] truncate rounded-md border border-white/15 bg-black/55 px-2 py-1 text-[10px] font-semibold text-white backdrop-blur">
                  {p.categories.name}
                </span>
              )}
              {p.status === "vendido" && (
                <span className="absolute left-2 top-2 rounded-md bg-background/90 px-2 py-1 text-[10px] font-bold uppercase text-foreground">
                  {PRODUCT_STATUS_LABEL["vendido"]}
                </span>
              )}
              {p.is_demo && (
                <span className="absolute right-2 top-2 rounded-md bg-destructive px-2 py-1 text-[10px] font-bold text-white">
                  DEMO
                </span>
              )}
              {!p.is_demo && p.status !== "vendido" && (
                <span className="absolute right-2 top-2 rounded-md bg-background/90 px-2 py-1 text-[10px] font-bold text-foreground">
                  {p.condition === "novo" ? "Novo" : "Usado"}
                </span>
              )}
            </div>
            <div className="flex min-h-[142px] flex-col p-3 sm:min-h-[154px] sm:p-3.5">
              <p className="line-clamp-2 min-h-10 text-[13px] font-medium leading-5 text-card-foreground sm:text-sm">{p.name}</p>
              <p className="mt-2 font-display text-lg font-black leading-tight tracking-tight text-primary sm:text-xl">{formatKz(p.price)}</p>
              <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                <p className="flex min-w-0 items-center gap-1 truncate text-[11px] text-muted-foreground sm:text-xs">
                  <MapPin className="h-3 w-3 shrink-0" /> <span className="truncate">{p.location || p.sellers?.municipality || "Bié"}</span>
                </p>
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-border text-muted-foreground transition group-hover:border-primary/30 group-hover:bg-primary/10 group-hover:text-primary">
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className="mt-1 truncate text-[11px] text-muted-foreground">{sellerName(p.sellers)}</p>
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
