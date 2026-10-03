import { Link, useNavigate } from "@tanstack/react-router";
import { Search, Store, Shield, BriefcaseBusiness, Bike, UserRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useIsAdmin, useSession } from "@/hooks/use-session";

export function SiteHeader({ initialQuery = "" }: { initialQuery?: string }) {
  const navigate = useNavigate();
  const [q, setQ] = useState(initialQuery);
  const { user } = useSession();
  const { isAdmin } = useIsAdmin();

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    navigate({ to: "/pesquisa", search: { q: q.trim() || undefined } });
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border/60 bg-background/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2">
            <img
              src="/bazar-do-bie-logo.svg"
              alt="Logótipo Bazar do Bié"
              className="h-14 w-14 shrink-0 rounded-xl object-contain"
            />
            <span className="font-display text-lg font-black leading-none">
              Bazar do <span className="text-primary">Bié</span>
            </span>
          </Link>
          <div className="flex items-center gap-2">
            <Link to="/servicos" className="inline-flex items-center gap-1 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold">
              <BriefcaseBusiness className="h-4 w-4" /> Serviços
            </Link>
            <Link to="/mototaxi" className="inline-flex items-center gap-1 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold">
              <Bike className="h-4 w-4" /> Mototáxi
            </Link>
            {user && (
              <Link to="/mototaxi-passageiro" className="inline-flex items-center gap-1 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-xs font-bold text-primary">
                <UserRound className="h-4 w-4" /> Painel do Passageiro
              </Link>
            )}
            {isAdmin && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold"
              >
                <Shield className="h-4 w-4" /> Admin
              </Link>
            )}
            <Link
              to={user ? "/painel" : "/auth"}
              className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground"
            >
              <Store className="h-4 w-4" /> {user ? "Meu painel" : "Vender"}
            </Link>
          </div>
        </div>
        <form onSubmit={onSubmit} className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Procurar produtos, serviços, vendedores, municípios…"
            className="h-11 w-full rounded-xl border border-border bg-card pl-9 pr-3 text-sm outline-none focus:border-primary"
            aria-label="Pesquisar"
          />
        </form>
      </div>
    </header>
  );
}
