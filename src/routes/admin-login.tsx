import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ShieldCheck, Store, Copy, LogOut } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin-login")({
  head: () => ({ meta: [{ title: "Acesso do administrador — Bazar do Bié" }, { name: "robots", content: "noindex,nofollow" }] }),
  component: AdminLoginPage,
});

function AdminLoginPage() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [user, setUser] = useState<{id:string; email?: string | undefined} | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [checked, setChecked] = useState(false);
  const checkedUser = useRef("");

  const verifySession = useCallback(async () => {
    setChecking(true);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const current = sessionData.session?.user;
      if (!current) {
        setUser(null); setIsAdmin(false); setChecked(true); return;
      }
      setUser({ id: current.id, email: current.email });
      const { data, error } = await supabase.from("user_roles").select("role")
        .eq("user_id", current.id).eq("role", "admin").maybeSingle();
      if (error) throw error;
      setIsAdmin(!!data);
      setChecked(true);
      if (data) await navigate({ to: "/admin", replace: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível verificar a conta.");
      setChecked(true);
    } finally {
      setChecking(false);
    }
  }, [navigate]);

  useEffect(() => {
    void verifySession();
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") { setUser(null); setIsAdmin(false); setChecked(true); }
      if (event === "SIGNED_IN" && session?.user && checkedUser.current !== session.user.id) {
        checkedUser.current = session.user.id;
        window.setTimeout(() => void verifySession(), 0);
      }
    });
    return () => data.subscription.unsubscribe();
  }, [verifySession]);

  async function googleLogin() {
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/admin-login` },
      });
      if (error) throw error;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao iniciar o acesso Google.";
      const lower = message.toLowerCase();
      if (lower.includes("provider is not enabled") || lower.includes("unsupported provider")) {
        toast.error("O acesso Google ainda não está ativado no Supabase. Abre Authentication → Providers → Google e ativa-o.");
      } else if (lower.includes("redirect") || lower.includes("callback") || lower.includes("url")) {
        toast.error("O endereço de retorno não está autorizado. Confirma Authentication → URL Configuration no Supabase.");
      } else {
        toast.error(message);
      }
      setBusy(false);
    }
  }

  async function copySql() {
    if (!user) return;
    const sql = `insert into public.user_roles (user_id, role) values ('${user.id}', 'admin') on conflict (user_id, role) do nothing;`;
    try {
      await navigator.clipboard.writeText(sql);
      toast.success("SQL copiado. Execute-o no SQL Editor do Supabase.");
    } catch {
      toast.error("Não foi possível copiar. Selecione e copie o SQL apresentado.");
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <section className="w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-xl sm:p-8">
        <Link to="/" className="mb-7 flex items-center justify-center gap-2 font-display text-xl font-black">
          <Store className="h-6 w-6 text-primary" /> Bazar do <span className="text-primary">Bié</span>
        </Link>
        <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-primary/10 text-primary"><ShieldCheck className="h-7 w-7" /></div>
        <p className="text-center text-xs font-bold uppercase tracking-[.18em] text-primary">Área restrita</p>
        <h1 className="mt-2 text-center font-display text-2xl font-black">Acesso do administrador</h1>
        <p className="mt-2 text-center text-sm leading-6 text-muted-foreground">Entra com a tua conta Google. Só contas autorizadas podem gerir a plataforma.</p>

        {checking ? (
          <p className="mt-6 rounded-xl bg-secondary p-4 text-center text-sm">A verificar a sessão…</p>
        ) : user && !isAdmin ? (
          <div className="mt-6 space-y-3">
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
              <p className="font-bold">Conta Google autenticada, mas sem permissão de administrador.</p>
              <p className="mt-1 break-all text-muted-foreground">{user.email}</p>
            </div>
            <p className="text-sm text-muted-foreground">Para autorizar esta conta, abre o Supabase → SQL Editor e executa este comando. Confirma que o email acima é realmente o teu antes de o executar.</p>
            <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-xl bg-secondary p-3 text-xs">insert into public.user_roles (user_id, role) values ('{user.id}', 'admin') on conflict (user_id, role) do nothing;</pre>
            <button onClick={copySql} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-border font-semibold"><Copy className="h-4 w-4" /> Copiar SQL de autorização</button>
            <button onClick={() => void verifySession()} className="h-11 w-full rounded-xl bg-primary font-bold text-primary-foreground">Já executei o SQL — verificar novamente</button>
            <button onClick={() => void supabase.auth.signOut()} className="flex h-10 w-full items-center justify-center gap-2 text-sm text-muted-foreground"><LogOut className="h-4 w-4" /> Terminar sessão</button>
          </div>
        ) : (
          <div className="mt-6 space-y-3">
            <button type="button" onClick={googleLogin} disabled={busy} className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-border bg-background px-4 font-semibold transition hover:bg-secondary disabled:opacity-50">
              <svg aria-hidden="true" viewBox="0 0 48 48" className="h-5 w-5"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 3.56 13.22l7.98 6.19C13.43 13.72 18.25 9.5 24 9.5Z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.76 7.18l7.73 6C44.42 37.97 46.98 31.88 46.98 24.55Z"/><path fill="#FBBC05" d="M11.53 28.59A14.4 14.4 0 0 1 10.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 1 24c0 3.88.93 7.55 2.56 10.78l7.97-6.19Z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.15 1.45-4.9 2.3-8.18 2.3-5.75 0-10.57-3.88-12.31-9.1l-7.98 6.19C6.51 43.02 14.62 48 24 48Z"/></svg>
              {busy ? "A abrir o Google…" : "Continuar com Google"}
            </button>
            <div className="rounded-xl border border-border bg-secondary/50 p-3 text-xs leading-5 text-muted-foreground">
              <p className="font-bold text-foreground">Se o Google não abrir</p>
              <p className="mt-1">No Supabase, ativa Authentication → Providers → Google e configura o Client ID/Secret do Google Cloud. Em Authentication → URL Configuration, adiciona o endereço publicado do site em Site URL e permite esse mesmo domínio nos Redirect URLs.</p>
            </div>
            <Link to="/auth" className="block text-center text-sm text-muted-foreground hover:text-primary">Entrar como vendedor</Link>
          </div>
        )}
        <p className="mt-6 text-center text-xs leading-5 text-muted-foreground">O login Google autentica a identidade; a permissão de administrador é atribuída separadamente no banco de dados.</p>
        <Link to="/" className="mt-5 block text-center text-sm font-semibold text-primary">Voltar à página inicial</Link>
      </section>
    </main>
  );
}
