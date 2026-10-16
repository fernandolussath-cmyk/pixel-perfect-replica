import { Link, useNavigate } from "@tanstack/react-router";
import { Search, Store, Shield, BriefcaseBusiness, CarFront, UserRound, Menu, X, ShoppingBag, Home, MessageCircle, Bell, Truck, UtensilsCrossed, Sun, Moon } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useIsAdmin, useSession } from "@/hooks/use-session";

export function SiteHeader({ initialQuery = "" }: { initialQuery?: string }) {
  const navigate = useNavigate();
  const [q, setQ] = useState(initialQuery);
  const [menuOpen, setMenuOpen] = useState(false);
  const [darkTheme, setDarkTheme] = useState(false);
  const { user } = useSession();

  useEffect(() => {
    const savedTheme = localStorage.getItem("bazar-do-bie-theme");
    const enabled = savedTheme === "dark";
    document.documentElement.classList.toggle("dark", enabled);
    setDarkTheme(enabled);
  }, []);

  function toggleTheme() {
    const nextDark = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", nextDark);
    localStorage.setItem("bazar-do-bie-theme", nextDark ? "dark" : "light");
    setDarkTheme(nextDark);
  }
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
          <div className="relative flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={darkTheme ? "Activar tema claro" : "Activar tema escuro"}
              title={darkTheme ? "Tema claro" : "Tema escuro"}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-card text-foreground shadow-sm transition hover:border-primary hover:bg-primary/5"
            >
              {darkTheme ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
            {user && (
              <Link to="/notificacoes" aria-label="Notificações" className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-card text-foreground shadow-sm hover:border-primary">
                <Bell className="h-5 w-5" />
              </Link>
            )}
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-card text-foreground shadow-sm transition hover:border-primary hover:bg-primary/5"
            >
              {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-14 z-50 w-64 rounded-2xl border border-border bg-background p-2 shadow-xl">
                <p className="px-3 pb-2 pt-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                  Menu do Bazar do Bié
                </p>
                <Link
                  to="/"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-primary/5"
                >
                  <Home className="h-5 w-5 text-primary" /> Página inicial
                </Link>
                <a href="/alimentacao" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl border border-emerald-600/20 bg-emerald-600/10 px-3 py-3 text-sm font-extrabold text-emerald-700 hover:bg-emerald-600/20 dark:text-emerald-300" aria-label="Abrir Bazar do Bié Alimentação"><UtensilsCrossed className="h-5 w-5 shrink-0" /> Bazar do Bié Alimentação <span className="ml-auto" aria-hidden="true">→</span></a>
                <Link
                  to="/servicos"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-primary/5"
                >
                  <BriefcaseBusiness className="h-5 w-5 text-primary" /> Serviços
                </Link>
                <Link
                  to="/mototaxi"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-primary/5"
                >
                  <CarFront className="h-5 w-5 text-primary" /> Bazar do Bié Transportes
                </Link>
                <Link
                  to="/express"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-3 rounded-xl bg-primary/5 px-3 py-3 text-sm font-bold text-primary"
                >
                  <Truck className="h-5 w-5" /> Bazar do Bié Express
                </Link>
                
                <Link to={user ? "/alimentacao-restaurante" : "/auth"} onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-primary/5"><Store className="h-5 w-5 text-primary" /> Painel do Restaurante</Link>
                <Link
                  to="/pesquisa"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-primary/5"
                >
                  <ShoppingBag className="h-5 w-5 text-primary" /> Produtos
                </Link>
                {user && (
                  <Link
                    to="/mensagens"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-3 rounded-xl bg-primary/5 px-3 py-3 text-sm font-bold text-primary"
                  >
                    <MessageCircle className="h-5 w-5" /> Mensagens
                  </Link>
                )}
                {user && (
                  <Link
                    to="/mototaxi-passageiro"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-3 rounded-xl bg-primary/5 px-3 py-3 text-sm font-bold text-primary"
                  >
                    <UserRound className="h-5 w-5" /> Painel do Passageiro
                  </Link>
                )}
                {isAdmin && (
                  <Link
                    to="/admin"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-primary/5"
                  >
                    <Shield className="h-5 w-5 text-primary" /> Painel Admin
                  </Link>
                )}
                <Link
                  to={user ? "/painel" : "/auth"}
                  onClick={() => setMenuOpen(false)}
                  className="mt-1 flex items-center gap-3 rounded-xl bg-primary px-3 py-3 text-sm font-bold text-primary-foreground"
                >
                  <Store className="h-5 w-5" /> {user ? "Meu painel" : "Vender / Entrar"}
                </Link>
              </div>
            )}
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
