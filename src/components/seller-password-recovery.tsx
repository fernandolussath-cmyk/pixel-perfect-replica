import { useEffect, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { cancelSellerRecovery, changeRecoveredSellerPassword, verifySellerRecovery } from "@/lib/seller-recovery.functions";
import { normalizeRecoveryPhone, RECOVERY_RESEND_SECONDS, validRecoveryPassword } from "@/lib/seller-recovery";

const inputCls = "h-11 w-full rounded-xl border border-border bg-card px-3 text-sm outline-none focus:border-primary";
const genericMessage = "Se o email corresponder a uma conta, receberá as instruções de recuperação. Verifique também a pasta de spam.";

export function SellerPasswordRecovery({ onReturn }: { onReturn: () => void }) {
  const verify = useServerFn(verifySellerRecovery);
  const changePassword = useServerFn(changeRecoveredSellerPassword);
  const cancel = useServerFn(cancelSellerRecovery);
  const [step, setStep] = useState<"request" | "code" | "password">("request");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    // Old link-based recovery must not bypass the phone and manual-code checks.
    if (new URLSearchParams(window.location.hash.slice(1)).get("type") === "recovery") {
      window.history.replaceState(null, "", window.location.pathname);
      void supabase.auth.signOut({ scope: "local" });
      setNotice("Peça um novo código para recuperar a palavra-passe com o email e telefone do registo.");
    }
    return () => window.clearInterval(timer);
  }, []);

  async function requestCode() {
    if (cooldown > 0 || busy) return;
    if (!normalizeRecoveryPhone(phone)) {
      setError("Indique um telefone angolano válido com 9 dígitos, com ou sem +244.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await cancel();
      // Auth owns code generation and delivery. Never look up an anonymous account or phone.
      try {
        await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
      } catch {
        // Identical outcome for unknown accounts, provider errors and rate limits.
      }
      setCode("");
      setStep("code");
      setNotice(genericMessage);
      setCooldown(RECOVERY_RESEND_SECONDS);
    } catch {
      setError("A recuperação está temporariamente indisponível. Tente novamente mais tarde.");
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (step === "request") { await requestCode(); return; }
    setError("");
    if (step === "password" && !validRecoveryPassword(password, confirmation)) {
      setError(password.length < 8 ? "A palavra-passe deve ter pelo menos 8 caracteres." : "As palavras-passe não coincidem.");
      return;
    }
    setBusy(true);
    try {
      if (step === "code") {
        const result = await verify({ data: { email: email.trim(), phone, code } });
        if (!result.ok) {
          setError("Não foi possível validar a recuperação. Confirme os dados ou peça um novo código.");
          setCode("");
          return;
        }
        setCode("");
        setNotice("");
        setStep("password");
      } else {
        const result = await changePassword({ data: { password, confirmation } });
        setPassword("");
        setConfirmation("");
        if (!result.ok) {
          setStep("request");
          setError("Não foi possível alterar a palavra-passe. Peça um novo código e tente novamente.");
          return;
        }
        await supabase.auth.signOut({ scope: "local" });
        toast.success("Palavra-passe alterada com sucesso. Entre com a nova palavra-passe.");
        onReturn();
      }
    } catch {
      setError("Não foi possível concluir a recuperação. Tente novamente ou peça um novo código.");
    } finally {
      setBusy(false);
    }
  }

  async function returnToLogin() {
    setBusy(true);
    try {
      await cancel();
      setPassword(""); setConfirmation(""); setCode(""); onReturn();
    } catch {
      setError("Não foi possível terminar a recuperação. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4 rounded-2xl border border-border bg-card p-5">
      <h1 className="font-display text-xl font-black">{step === "password" ? "Nova palavra-passe" : "Recuperar palavra-passe"}</h1>
      {notice && <p role="status" className="text-sm text-muted-foreground">{notice}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {step === "request" && <>
        <label className="block space-y-1 text-sm font-semibold">Email da conta
          <input required type="email" autoComplete="email" maxLength={254} className={inputCls} value={email} onChange={(e) => setEmail(e.target.value)} disabled={busy} />
        </label>
        <label className="block space-y-1 text-sm font-semibold">Telefone usado no registo
          <input required type="tel" autoComplete="tel" maxLength={40} placeholder="923 000 000 ou +244 923 000 000" className={inputCls} value={phone} onChange={(e) => setPhone(e.target.value)} disabled={busy} />
        </label>
      </>}
      {step === "code" && <label className="block space-y-1 text-sm font-semibold">Código de recuperação
        <input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000" className={inputCls} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} disabled={busy} />
      </label>}
      {step === "password" && <>
        <label className="block space-y-1 text-sm font-semibold">Nova palavra-passe
          <input required type="password" autoComplete="new-password" minLength={8} maxLength={128} className={inputCls} value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} />
        </label>
        <label className="block space-y-1 text-sm font-semibold">Confirmar nova palavra-passe
          <input required type="password" autoComplete="new-password" minLength={8} maxLength={128} className={inputCls} value={confirmation} onChange={(e) => setConfirmation(e.target.value)} disabled={busy} />
        </label>
      </>}
      <Button type="submit" disabled={busy || (step === "request" && cooldown > 0)} className="h-11 w-full rounded-xl font-bold">
        {busy ? "Aguarde…" : step === "request" ? "Enviar código" : step === "code" ? "Verificar código" : "Guardar nova palavra-passe"}
      </Button>
      {step === "code" && <div className="flex flex-wrap gap-x-3 gap-y-1">
        <Button type="button" variant="link" disabled={busy || cooldown > 0} onClick={() => void requestCode()} className="h-11 px-0">
          {cooldown > 0 ? `Reenviar código (${cooldown}s)` : "Reenviar código"}
        </Button>
        <Button type="button" variant="link" disabled={busy} className="h-11 px-0" onClick={() => { setStep("request"); setNotice(""); setError(""); }}>Corrigir email ou telefone</Button>
      </div>}
      <Button type="button" variant="link" disabled={busy} className="h-11 w-full" onClick={() => void returnToLogin()}>Voltar para entrar</Button>
    </form>
  );
}