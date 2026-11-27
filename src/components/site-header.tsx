import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { Search, Store, Shield, BriefcaseBusiness, CarFront, UserRound, Menu, X, ShoppingBag, ShoppingCart, Home, MessageCircle, Bell, Truck, UtensilsCrossed, Sun, Moon, Check, Users } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useIsAdmin, useSession } from "@/hooks/use-session";
import { supabase } from "@/integrations/supabase/client";
import { useCart } from "@/lib/cart";
import { useSiteSettings } from "@/lib/queries";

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
  const { data: siteSettings } = useSiteSettings();
  const [cachedLogo, setCachedLogo] = useState<string>(() => {
    if (typeof window === "undefined") return "/bazar-do-bie-logo-recovery.svg";
    try {
      return localStorage.getItem("bazar-do-bie-logo-cache") || "/bazar-do-bie-logo-recovery.svg";
    } catch {
      return "/bazar-do-bie-logo-recovery.svg";
    }
  });

  useEffect(() => {
    const freshLogo = siteSettings?.logo_url;
    if (!freshLogo) return;
    setCachedLogo(freshLogo);
    try {
      localStorage.setItem("bazar-do-bie-logo-cache", freshLogo);
    } catch {
      // Cache is an optimization; logo loading remains functional without it.
    }
  }, [siteSettings?.logo_url]);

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
      <header className={`sticky top-0 z-30 border-b ${homepageStyle ? "border-border/70 bg-background text-foreground shadow-sm" : "border-border bg-background"}`}>
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-3 pb-3 pt-2.5 sm:px-4 sm:pb-3.5 sm:pt-3">
          <div className={`flex items-center gap-2.5 sm:gap-3 ${homepageStyle ? "rounded-2xl bg-gradient-to-r from-[#0758c9] via-[#087fd0] to-[#10b99a] px-2.5 py-2 text-white shadow-sm sm:px-3" : ""}`}>
            <Link to="/" className={`flex min-w-0 shrink-0 items-center gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 ${homepageStyle ? "focus-visible:ring-primary/50" : "focus-visible:ring-primary/50"}`}>
              <img
                src={cachedLogo || siteSettings?.logo_url || "/bazar-do-bie-logo-recovery.svg"}
                alt="Logótipo Bazar do Bié"
                className="h-12 w-16 shrink-0 object-contain sm:h-14 sm:w-20" loading="eager" fetchPriority="high" decoding="sync"
              />
              <span className={`hidden font-display text-[17px] font-black leading-tight tracking-tight sm:block ${homepageStyle ? "text-white" : "text-foreground"}`}>
                Bazar do <span className={homepageStyle ? "text-white/80" : "text-primary"}>Bié</span>
                <span className={`mt-1 block text-[9px] font-semibold uppercase tracking-[0.2em] ${homepageStyle ? "text-white/70" : "text-muted-foreground"}`}>Marketplace & serviços</span>
              </span>
            </Link>

            <div className="relative ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
              <Link to="/carrinho" aria-label={`Carrinho${cartCount ? `, ${cartCount} artigos` : ""}`} className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/30 bg-white text-slate-900 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:h-11 sm:w-11">
                <ShoppingCart className="h-[19px] w-[19px]" />
                {cartCount > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#f97316] px-1 text-[10px] font-bold text-white shadow-sm">{cartCount > 99 ? "99+" : cartCount}</span>}
              </Link>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={darkTheme ? "Activar tema claro" : "Activar tema escuro"}
                title={darkTheme ? "Tema claro" : "Tema escuro"}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/30 bg-white text-slate-900 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:h-11 sm:w-11"
              >
                {darkTheme ? <Sun className="h-[19px] w-[19px]" /> : <Moon className="h-[19px] w-[19px]" />}
              </button>
              {user && (
                <Link to="/notificacoes" aria-label="Notificações" className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/30 bg-white text-slate-900 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:h-11 sm:w-11">
                  <Bell className="h-[19px] w-[19px]" />
                </Link>
              )}
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-expanded={menuOpen}
                aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/30 bg-white text-slate-900 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:h-11 sm:w-11"
              >
                {menuOpen ? <X className="h-[19px] w-[19px]" /> : <Menu className="h-[19px] w-[19px]" />}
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
                  <Link to="/pesquisa" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-primary/5"><ShoppingBag className="h-5 w-5 text-primary" /> Produtos</Link>
                  <Link to="/acompanhar-encomenda" onClick={() => setMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold hover:bg-primary/5"><Truck className="h-5 w-5 text-primary" /> Acompanhar encomenda</Link>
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
            <form onSubmit={onSubmit} className={`group relative overflow-hidden rounded-2xl ${homepageStyle ? "border border-border bg-card shadow-sm" : "border border-border bg-card"}`}>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Procurar produtos, serviços, vendedores, municípios…"
                className="h-11 w-full bg-transparent pl-11 pr-4 text-sm text-foreground outline-none placeholder:text-muted-foreground sm:h-12"
                aria-label="Pesquisar"
              />
            </form>
          )}

          {homepageStyle && activeAd && (
            <a href={activeAd.imageUrl} target="_blank" rel="noopener noreferrer" aria-label="Ver publicidade" className="relative block h-[112px] w-full overflow-hidden rounded-2xl border border-border/70 bg-muted shadow-sm sm:h-[150px]">
              <img key={activeAd.id} src={activeAd.imageUrl} alt="Publicidade" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
              <span className="absolute left-2 top-2 rounded-md bg-black/65 px-2 py-1 text-[9px] font-bold uppercase tracking-[0.12em] text-white backdrop-blur-sm">Publicidade</span>
            </a>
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
