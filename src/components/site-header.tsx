import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Search, Store, Shield, BriefcaseBusiness, CarFront, UserRound, Menu, X, ShoppingBag, ShoppingCart, Home, MessageCircle, Bell, Truck, UtensilsCrossed, Sun, Moon, Check, Users } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useIsAdmin, useSession } from "@/hooks/use-session";
import { supabase } from "@/integrations/supabase/client";
import { useCart } from "@/lib/cart";

export function SiteHeader({ initialQuery = "", showSearch = true, homepageStyle = false }: { initialQuery?: string; showSearch?: boolean; homepageStyle?: boolean }) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [q, setQ] = useState(initialQuery);
  const [menuOpen, setMenuOpen] = useState(false);
  const [darkTheme, setDarkTheme] = useState(false);
  const [adIndex, setAdIndex] = useState(0);
  const { user } = useSession();
  const { count: cartCount } = useCart();
  const { isAdmin } = useIsAdmin();

  const homepageAds = useQuery({
    queryKey: ["homepage-ads-header"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("homepage_ads")
        .select("id,storage_path,position")
        .eq("active", true)
        .order("position", { ascending: true })
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []).map((ad: any) => ({
        ...ad,
        imageUrl: supabase.storage.from("homepage-ads").getPublicUrl(ad.storage_path).data.publicUrl,
      }));
    },
    staleTime: 5 * 60_000,
  });

  const adCount = homepageAds.data?.length ?? 0;

  useEffect(() => {
    const savedTheme = localStorage.getItem("bazar-do-bie-theme");
    const enabled = savedTheme === "dark";
    document.documentElement.classList.toggle("dark", enabled);
    setDarkTheme(enabled);
  }, []);

  useEffect(() => {
    if (adCount < 2) {
      setAdIndex(0);
      return;
    }
    const timer = window.setInterval(() => setAdIndex((current) => (current + 1) % adCount), 5000);
    return () => window.clearInterval(timer);
  }, [adCount]);

  function toggleTheme() {
    const nextDark = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", nextDark);
    localStorage.setItem("bazar-do-bie-theme", nextDark ? "dark" : "light");
    setDarkTheme(nextDark);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    navigate({ to: "/pesquisa", search: { q: q.trim() || undefined } });
  }

  const activeAd = adCount ? homepageAds.data![adIndex % adCount] : null;

  return (
    <>
      <header className={`sticky top-0 z-30 border-b border-border/30 backdrop-blur ${homepageStyle ? "bg-[#ff1744]/95 text-white" : "bg-background/95"}`}>
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-3 py-2.5 sm:px-4 sm:py-3">
          <div className="flex items-center gap-2 sm:gap-3">
            <Link to="/" className="flex min-w-0 shrink-0 items-center gap-2">
              <img
                src="/bazar-do-bie-logo.svg"
                alt="Logótipo Bazar do Bié"
                className="h-11 w-11 shrink-0 rounded-xl object-contain sm:h-14 sm:w-14"
              />
              <span className="hidden font-display text-lg font-black leading-none sm:block">
                Bazar do <span className="text-primary">Bié</span>
              </span>
            </Link>

            {activeAd && (
              <div className="relative ml-1 h-10 min-w-0 flex-1 overflow-hidden rounded-lg border border-border bg-card sm:ml-2 sm:h-11 sm:max-w-[180px]">
                <img
                  key={activeAd.id}
                  src={activeAd.imageUrl}
                  alt="Publicidade"
                  loading="lazy"
                  decoding="async"
                  className="absolute inset-0 h-full w-full object-cover"
                />
                <span className="absolute bottom-0.5 left-1.5 rounded bg-black/55 px-1 text-[7px] font-bold uppercase tracking-wide text-white">Publicidade</span>
              </div>
            )}

            <div className="relative ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
              <Link to="/carrinho" aria-label={`Carrinho${cartCount ? `, ${cartCount} artigos` : ""}`} className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card text-foreground shadow-sm transition hover:border-primary hover:bg-primary/5 sm:h-11 sm:w-11">
                <ShoppingCart className="h-5 w-5" />
                {cartCount > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">{cartCount > 99 ? "99+" : cartCount}</span>}
              </Link>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={darkTheme ? "Activar tema claro" : "Activar tema escuro"}
                title={darkTheme ? "Tema claro" : "Tema escuro"}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card text-foreground shadow-sm transition hover:border-primary hover:bg-primary/5 sm:h-11 sm:w-11"
              >
                {darkTheme ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
              </button>
              {user && (
                <Link to="/notificacoes" aria-label="Notificações" className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card text-foreground shadow-sm hover:border-primary sm:h-11 sm:w-11">
                  <Bell className="h-5 w-5" />
                </Link>
              )}
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-expanded={menuOpen}
                aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card text-foreground shadow-sm transition hover:border-primary hover:bg-primary/5 sm:h-11 sm:w-11"
              >
                {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>

              {menuOpen && (
                <div className="absolute right-0 top-12 z-50 w-64 rounded-2xl border border-border bg-background p-2 text-foreground shadow-xl sm:top-14">
                  <p className="px-3 pb-2 pt-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">Menu</p>
                  <Link to="/" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-primary/5"><Home className="h-5 w-5 text-primary" /> Página inicial</Link>
                  <Link to="/alimentacao" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl border border-emerald-600/20 bg-emerald-600/10 px-3 py-3 text-sm font-extrabold text-emerald-700 hover:bg-emerald-600/20 dark:text-emerald-300"><UtensilsCrossed className="h-5 w-5 shrink-0" /> Alimentação <span className="ml-auto" aria-hidden="true">→</span></Link>
                  <Link to="/servicos" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-primary/5"><BriefcaseBusiness className="h-5 w-5 text-primary" /> Serviços</Link>
                  <Link to="/mototaxi" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-primary/5"><CarFront className="h-5 w-5 text-primary" /> Transportes</Link>
                  <Link to="/express" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl bg-primary/5 px-3 py-3 text-sm font-bold text-primary"><Truck className="h-5 w-5" /> Bazar do Bié Express</Link>
                  <Link to={user ? "/alimentacao-restaurante" : "/auth"} onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-primary/5"><Store className="h-5 w-5 text-primary" /> Painel do Restaurante</Link>
                  <Link to="/pesquisa" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-primary/5"><ShoppingBag className="h-5 w-5 text-primary" /> Produtos</Link>\n                  <Link to="/acompanhar-encomenda" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-primary/5"><Truck className="h-5 w-5 text-primary" /> Acompanhar encomenda</Link>
                  {user && <Link to="/afiliados" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-primary/5"><Users className="h-5 w-5 text-primary" /> Programa de afiliados</Link>}
                  {user && <Link to="/mensagens" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl bg-primary/5 px-3 py-3 text-sm font-bold text-primary"><MessageCircle className="h-5 w-5" /> Mensagens</Link>}
                  {user && <Link to="/mototaxi-passageiro" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl bg-primary/5 px-3 py-3 text-sm font-bold text-primary"><UserRound className="h-5 w-5" /> Painel do Passageiro</Link>}
                  {user && <Link to="/bazar-seguro" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-primary/5"><Shield className="h-5 w-5 text-primary" /> Bazar Seguro</Link>}
                  {isAdmin && <Link to="/admin" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-primary/5"><Shield className="h-5 w-5 text-primary" /> Painel Admin</Link>}
                  <Link to={user ? "/painel" : "/auth"} onClick={() => setMenuOpen(false)} className="mt-1 flex items-center gap-3 rounded-xl bg-primary px-3 py-3 text-sm font-bold text-primary-foreground"><Store className="h-5 w-5" /> {user ? "Meu painel" : "Entrar / Conta"}</Link>
                </div>
              )}
            </div>
          </div>

          {showSearch && (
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
          )}
        </div>
      </header>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-border/80 bg-background/95 px-2 pb-[env(safe-area-inset-bottom)] pt-1.5 shadow-[0_-8px_30px_rgba(0,0,0,0.08)] backdrop-blur md:hidden" aria-label="Navegação principal">
        <div className="mx-auto grid max-w-lg grid-cols-4 gap-1">
          {(() => { const active = pathname === "/"; return <Link to="/" className={`relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-bold transition ${active ? "bg-[#ff1744]/10 text-[#ff1744]" : "text-foreground hover:bg-primary/5"}`}><Home className="h-5 w-5" />Início{active && <Check className="absolute right-2 top-1 h-3.5 w-3.5" strokeWidth={3} />}</Link>; })()}
          {(() => { const active = pathname.startsWith("/servicos"); return <Link to="/servicos" className={`relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-bold transition ${active ? "bg-[#ff1744]/10 text-[#ff1744]" : "text-foreground hover:bg-primary/5"}`}><BriefcaseBusiness className="h-5 w-5" />Serviços{active && <Check className="absolute right-2 top-1 h-3.5 w-3.5" strokeWidth={3} />}</Link>; })()}
          {(() => { const active = pathname.startsWith("/mototaxi"); return <Link to="/mototaxi" className={`relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-bold transition ${active ? "bg-[#ff1744]/10 text-[#ff1744]" : "text-foreground hover:bg-primary/5"}`}><CarFront className="h-5 w-5" />Transporte{active && <Check className="absolute right-2 top-1 h-3.5 w-3.5" strokeWidth={3} />}</Link>; })()}
          {(() => { const active = pathname === "/painel" || pathname === "/auth"; return <Link to={user ? "/painel" : "/auth"} className={`relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[10px] font-bold transition ${active ? "bg-[#ff1744]/10 text-[#ff1744]" : "text-foreground hover:bg-primary/5"}`}><UserRound className="h-5 w-5" />Conta{active && <Check className="absolute right-2 top-1 h-3.5 w-3.5" strokeWidth={3} />}</Link>; })()}
        </div>
      </nav>
    </>
  );
}
