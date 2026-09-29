import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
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

  async function enterAdmin(userId: string) {
    const { data, error } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      await supabase.auth.signOut();
      throw new Error("Esta conta não tem permissões de administrador.");
    }
    await navigate({ to: "/admin", replace: true });
  }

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

          {user && !sessionLoading ? (
            <div className="mt-6 space-y-3">
              <p className="rounded-xl border border-border bg-background p-3 text-sm">
                Já existe uma sessão iniciada nesta aplicação.
              </p>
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
            <form onSubmit={onSubmit} className="mt-6 space-y-4">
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
