import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ShieldCheck, Store } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/use-session";

export const Route = createFileRoute("/admin/login")({
  head: () => ({
    meta: [
      { title: "Acesso do administrador — Bazar do Bié" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: AdminLoginPage,
});

const inputClass =
  "h-12 w-full rounded-xl border border-border bg-background px-4 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20";

function AdminLoginPage() {
  const navigate = useNavigate();
  const { user, loading: sessionLoading } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const oauthChecked = useRef(false);

  const enterAdmin = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      throw new Error(
        "A autenticação funcionou, mas esta conta ainda não tem a função admin. No Supabase, abre Authentication → Users, confirma o UID desta conta e atribui-lhe o papel admin em public.user_roles. Depois volta aqui e toca em “Continuar como conta atual”. Consulta docs/ADMIN_GOOGLE_SETUP.md no GitHub para ver os passos.",
      );
    }
    await navigate({ to: "/admin", replace: true });
  }, [navigate]);

  async function signInWithGoogle() {
    setBusy(true);
    try {
      const redirectTo = `${window.location.origin}/admin/login?oauth=google`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo },
      });
      if (error) throw error;
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      toast.error(
        /provider.*(not enabled|disabled)|unsupported provider/i.test(message)
          ? "O acesso Google ainda não está ativado no Supabase. Ativa Authentication → Providers → Google e configura as credenciais OAuth."
          : message || "Não foi possível iniciar o acesso com Google.",
      );
      setBusy(false);
    }
  }

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get("error_description") || params.get("error");
    if (oauthError) {
      const readableError = oauthError.replace(/\+/g, " ");
      toast.error(`Falha no acesso Google: ${readableError}`);
      window.history.replaceState({}, document.title, window.location.pathname);
      return;
    }
    if (sessionLoading || !user || oauthChecked.current || !params.has("oauth")) return;
    oauthChecked.current = true;
    setBusy(true);
    enterAdmin(user.id)
      .catch((error) => {
        toast.error(error instanceof Error ? error.message : "Esta conta Google não tem permissões de administrador.");
      })
      .finally(() => setBusy(false));
  }, [user, sessionLoading, enterAdmin]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        throw new Error(
          error.message === "Invalid login credentials"
            ? "Email ou palavra-passe incorretos."
            : error.message === "Email not confirmed"
              ? "Confirme primeiro o email da conta."
              : error.message,
        );
      }
      if (!data.user) throw new Error("Não foi possível identificar a conta.");
      await enterAdmin(data.user.id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível iniciar sessão.");
    } finally {
      setBusy(false);
    }
  }

  async function checkExistingSession() {
    if (!user) return;
    setBusy(true);
    try {
      await enterAdmin(user.id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Esta conta não tem acesso administrativo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-8 flex items-center justify-center gap-2 font-display text-xl font-black">
          <Store className="h-6 w-6 text-primary" />
          Bazar do <span className="text-primary">Bié</span>
        </Link>

        <section className="rounded-3xl border border-border bg-card p-6 shadow-xl sm:p-8">
          <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <ShieldCheck className="h-7 w-7" />
          </div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Área restrita</p>
          <h1 className="mt-2 font-display text-2xl font-black">Acesso do administrador</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Entre com a conta autorizada para gerir produtos, vendedores, pagamentos e definições da plataforma.
          </p>

          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={busy || sessionLoading}
            className="mt-6 flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-border bg-background px-4 font-semibold transition hover:bg-secondary disabled:opacity-50"
          >
            <svg aria-hidden="true" viewBox="0 0 48 48" className="h-5 w-5">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 3.56 13.22l7.98 6.19C13.43 13.72 18.25 9.5 24 9.5Z" />
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.76 7.18l7.73 6C44.42 37.97 46.98 31.88 46.98 24.55Z" />
              <path fill="#FBBC05" d="M11.53 28.59A14.4 14.4 0 0 1 10.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 1 24c0 3.88.93 7.55 2.56 10.78l7.97-6.19Z" />
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.91-5.8l-7.73-6c-2.15 1.45-4.9 2.3-8.18 2.3-5.75 0-10.57-3.88-12.31-9.1l-7.98 6.19C6.51 43.02 14.62 48 24 48Z" />
            </svg>
            {busy ? "A ligar à conta…" : "Continuar com Google"}
          </button>
          <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />ou usar email e palavra-passe<span className="h-px flex-1 bg-border" /></div>

          {user && !sessionLoading ? (
            <div className="space-y-3">
              <p className="rounded-xl border border-border bg-background p-3 text-sm">
                Sessão iniciada: <strong>{user.email ?? "Conta Google"}</strong>
              </p>
              <div className="space-y-2 rounded-xl border border-border bg-background p-3">
                <p className="text-sm font-semibold">Identificador da tua conta</p>
                <code className="block break-all text-xs">{user.id}</code>
                <p className="text-xs leading-5 text-muted-foreground">
                  Se ainda não tens a função admin, copia este identificador e usa-o no SQL Editor do Supabase. Não partilhes este identificador publicamente.
                </p>
                <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-secondary p-3 text-xs">{"insert into public.user_roles (user_id, role) values ('" + user.id + "', 'admin') on conflict (user_id, role) do nothing;"}</pre>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={checkExistingSession}
                className="h-12 w-full rounded-xl bg-primary font-bold text-primary-foreground disabled:opacity-50"
              >
                {busy ? "A verificar permissões…" : "Continuar como conta atual"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  await supabase.auth.signOut();
                  setPassword("");
                }}
                className="h-11 w-full rounded-xl border border-border font-semibold disabled:opacity-50"
              >
                Terminar sessão e usar outra conta
              </button>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-4">
              <label className="block space-y-2">
                <span className="text-sm font-semibold">Email do administrador</span>
                <input
                  className={inputClass}
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="admin@exemplo.com"
                />
              </label>
              <label className="block space-y-2">
                <span className="text-sm font-semibold">Palavra-passe</span>
                <input
                  className={inputClass}
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="A sua palavra-passe"
                />
              </label>
              <button
                disabled={busy || sessionLoading}
                className="h-12 w-full rounded-xl bg-primary font-bold text-primary-foreground transition hover:opacity-90 disabled:opacity-50"
              >
                {busy ? "A verificar acesso…" : "Entrar no painel"}
              </button>
            </form>
          )}
          <p className="mt-6 text-center text-xs leading-5 text-muted-foreground">
            O acesso é permitido apenas a contas que tenham a função de administrador atribuída na base de dados.
          </p>
        </section>

        <div className="mt-5 text-center">
          <Link to="/" className="text-sm font-semibold text-primary hover:underline">Voltar à página inicial</Link>
        </div>
      </div>
    </main>
  );
}
