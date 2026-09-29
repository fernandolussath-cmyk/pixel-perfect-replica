import { Link } from "@tanstack/react-router";
import { ImageOff, MapPin } from "lucide-react";
import { useSignedImageUrls } from "@/lib/images";
import { firstImage, sellerName, type ProductListItem } from "@/lib/queries";
import { formatKz, PRODUCT_STATUS_LABEL } from "@/lib/format";

export function ProductGrid({ products }: { products: ProductListItem[] }) {
  const paths = products.map(firstImage).filter(Boolean) as string[];
  const { data: urls } = useSignedImageUrls(paths);
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {products.map((p) => {
        const path = firstImage(p);
        const url = path ? urls?.[path] : null;
        return (
          <Link
            key={p.id}
            to="/produto/$id"
            params={{ id: p.id }}
            className="group overflow-hidden rounded-2xl border border-border bg-card transition-colors hover:border-primary/60"
          >
            <div className="relative aspect-square bg-muted">
              {url ? (
                <img src={url} alt={p.name} loading="lazy" className="h-full w-full object-cover" />
              ) : (
                <div className="grid h-full place-items-center text-muted-foreground">
                  <ImageOff className="h-6 w-6" />
                </div>
              )}
              {p.status === "vendido" && (
                <span className="absolute left-2 top-2 rounded-md bg-background/90 px-2 py-0.5 text-[10px] font-bold uppercase">
                  {PRODUCT_STATUS_LABEL['vendido']}
                </span>
              )}
              {p.is_demo && (
                <span className="absolute right-2 top-2 rounded-md bg-destructive px-2 py-0.5 text-[10px] font-bold">
                  DEMO
                </span>
              )}
            </div>
            <div className="space-y-1 p-3">
              <p className="line-clamp-2 text-sm font-medium leading-snug">{p.name}</p>
              <p className="font-display text-base font-black text-primary">{formatKz(p.price)}</p>
              <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                <MapPin className="h-3 w-3 shrink-0" /> {p.location || p.sellers?.municipality}
              </p>
              <p className="truncate text-xs text-muted-foreground">{sellerName(p.sellers)}</p>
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
