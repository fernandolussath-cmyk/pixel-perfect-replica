import { useEffect, useState, type FormEvent } from "react";
import { useLocation } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

const inputCls = "h-11 w-full rounded-xl border border-border bg-card px-3 text-sm outline-none focus:border-primary";

export function SellerPasswordRecovery({ onReturn }: { onReturn: () => void }) {
  const location = useLocation();
  const isResetRoute = location.pathname === "/reset-password";
  const [step, setStep] = useState<"request" | "waiting" | "password" | "invalid">(isResetRoute ? "waiting" : "request");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let recoverySeen = false;
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY" && session) {
        recoverySeen = true;
        setError("");
        setStep("password");
      } else if (event === "SIGNED_OUT" && isResetRoute && !recoverySeen) {
        setStep("invalid");
      }
    });

    // The Supabase client consumes the recovery link from the URL and emits
    // PASSWORD_RECOVERY. Check the resulting session as a fallback for links
    // whose event fired before this component subscribed; never trust the URL alone.
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active || !isResetRoute) return;
      const params = new URLSearchParams(window.location.hash.slice(1));
      const hasRecoveryMarker = params.get("type") === "recovery" || new URLSearchParams(window.location.search).get("type") === "recovery";
      if (!sessionError && data.session && hasRecoveryMarker) {
        recoverySeen = true;
        setStep("password");
        return;
      }
      if (!recoverySeen && !data.session && hasRecoveryMarker) setStep("invalid");
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [isResetRoute]);

  async function requestLink(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { error: requestError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (requestError) throw requestError;
      toast.success("Se o endereço corresponder a uma conta, receberá um link de recuperação por email. Verifique também o spam.");
      setStep("waiting");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar o link de recuperação. Tente novamente mais tarde.");
    } finally {
      setBusy(false);
    }
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (password.length < 8) {
      setError("A nova palavra-passe deve ter pelo menos 8 caracteres.");
      return;
    }
    if (password !== confirmation) {
      setError("As palavras-passe não coincidem.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session) throw new Error("A ligação de recuperação expirou ou já foi utilizada. Solicite um novo link.");
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      await supabase.auth.signOut({ scope: "local" });
      setPassword("");
      setConfirmation("");
      toast.success("Palavra-passe alterada com sucesso. Entre com a nova palavra-passe.");
      onReturn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível alterar a palavra-passe. Solicite um novo link.");
    } finally {
      setBusy(false);
    }
  }

  if (step === "password") {
    return (
      <form onSubmit={savePassword} className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <h1 className="font-display text-xl font-black">Nova palavra-passe</h1>
        <p className="text-sm text-muted-foreground">Defina e confirme a nova palavra-passe da sua conta.</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <label className="block space-y-1 text-sm font-semibold">Nova palavra-passe
          <input required type="password" autoComplete="new-password" minLength={8} maxLength={128} className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} />
        </label>
        <label className="block space-y-1 text-sm font-semibold">Confirmar nova palavra-passe
          <input required type="password" autoComplete="new-password" minLength={8} maxLength={128} className={inputCls} value={confirmation} onChange={(e) => setConfirmation(e.target.value)} disabled={busy} />
        </label>
        <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl font-bold">{busy ? "Aguarde…" : "Guardar nova palavra-passe"}</Button>
      </form>
    );
  }

  if (step === "waiting") {
    return (
      <div className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <h1 className="font-display text-xl font-black">Verifique o seu email</h1>
        <p className="text-sm text-muted-foreground">Se o endereço corresponder a uma conta, receberá um link para definir uma nova palavra-passe. Abra o link no mesmo navegador em que iniciou o pedido.</p>
        <Button type="button" variant="link" className="h-11 px-0" onClick={() => { setStep("request"); setError(""); }}>Usar outro email</Button>
        <Button type="button" variant="link" className="h-11 w-full" onClick={onReturn}>Voltar para entrar</Button>
      </div>
    );
  }

  if (step === "invalid") {
    return (
      <div className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <h1 className="font-display text-xl font-black">Link inválido ou expirado</h1>
        <p className="text-sm text-muted-foreground">A ligação de recuperação não é válida ou já expirou. Solicite um novo link para continuar.</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="button" className="h-11 w-full" onClick={() => { setStep("request"); setError(""); }}>Solicitar novo link</Button>
        <Button type="button" variant="link" className="h-11 w-full" onClick={onReturn}>Voltar para entrar</Button>
      </div>
    );
  }

  return (
    <form onSubmit={requestLink} className="space-y-4 rounded-2xl border border-border bg-card p-5">
      <h1 className="font-display text-xl font-black">Recuperar palavra-passe</h1>
      <p className="text-sm text-muted-foreground">Introduza o email associado à sua conta. Enviaremos um link para definir uma nova palavra-passe. Não será enviado nenhum código.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <label className="block space-y-1 text-sm font-semibold">Email da conta
        <input required type="email" autoComplete="email" maxLength={254} className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} />
      </label>
      <Button type="submit" disabled={busy} className="h-11 w-full rounded-xl font-bold">{busy ? "Aguarde…" : "Enviar link de recuperação"}</Button>
      <Button type="button" variant="link" className="h-11 w-full" onClick={onReturn}>Voltar para entrar</Button>
    </form>
  );
}
