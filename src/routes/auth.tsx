import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { seoHead } from "@/lib/seo";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMunicipalities } from "@/lib/queries";
import { ProvinceMunicipalitySelect } from "@/components/ProvinceMunicipalitySelect";
import { Button } from "@/components/ui/button";
import { SellerPasswordRecovery } from "@/components/seller-password-recovery";

export const Route = createFileRoute("/auth")({
  head: () => seoHead({ path: "/auth", title: "Vender em Angola — Criar conta no Bazar do Bié", description: "Bazar do Bié: comércio e serviços digitais em Angola. Cria a tua conta de vendedor. Expansão gradual; localidades disponíveis conforme o cadastro atual." }),

  component: AuthPage,
});

const inputCls = "h-11 w-full rounded-xl border border-border bg-card px-3 text-sm outline-none focus:border-primary";

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const { data: municipalities } = useMunicipalities();
  const [f, setF] = useState({
    email: "", password: "", confirm_password: "", full_name: "", store_name: "", phone: "", province: "Bié", municipality: "Kuito", address: "", partner_code: "", affiliate_referral_code: "",
  });
  const up = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const partnerCode = params.get("ref");
    const affiliateReferralCode = params.get("affiliate_ref");
    if (partnerCode || affiliateReferralCode) {
      setF((current) => ({
        ...current,
        partner_code: current.partner_code || (partnerCode || "").trim().toUpperCase(),
        affiliate_referral_code: current.affiliate_referral_code || (affiliateReferralCode || "").trim().toUpperCase(),
      }));
      setMode("signup");
    }
  }, []);

  async function goHome(userId: string) {
    const { data: authData } = await supabase.auth.getUser();
    if (authData.user?.id === userId && authData.user.user_metadata?.["user_category"] === "passageiro") {
      navigate({ to: "/mototaxi-cadastro", replace: true });
      return;
    }
    // Retoma o painel do motoqueiro apenas quando o utilizador veio desse destino.
    // O fluxo normal de login e de cadastro de vendedores permanece inalterado.
    if (typeof window !== "undefined") {
      try {
        if (window.sessionStorage.getItem("bazar-do-bie:mototaxi-return-path") === "/mototaxi-motorista") {
          window.sessionStorage.removeItem("bazar-do-bie:mototaxi-return-path");
          navigate({ to: "/mototaxi-motorista", replace: true });
          return;
        }
      } catch {
        // Se o armazenamento da sessão estiver bloqueado, continua com o fluxo normal.
      }
    }
    const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle();
    navigate({ to: data ? "/admin" : "/painel", replace: true });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "login") {
        const { data, error } = await supabase.auth.signInWithPassword({ email: f.email, password: f.password });
        if (error) throw new Error(error.message === "Invalid login credentials" ? "Email ou palavra-passe incorretos." : error.message === "Email not confirmed" ? "Confirme o seu email antes de entrar (verifique a caixa de entrada)." : error.message);
        await goHome(data.user.id);
      } else {
        if (f.full_name.trim().length < 3) throw new Error("Indique o nome completo.");
        if (f.phone.replace(/\D/g, "").length < 9) throw new Error("Indique um telefone válido.");
        if (f.password.length < 8) throw new Error("A palavra-passe deve ter pelo menos 8 caracteres.");
        if (f.password !== f.confirm_password) throw new Error("As palavras-passe não coincidem.");
        const { data, error } = await supabase.auth.signUp({
          email: f.email,
          password: f.password,
          options: {
            emailRedirectTo: `${window.location.origin}/painel`,
            data: {
              full_name: f.full_name.trim(),
              store_name: f.store_name.trim(),
              phone: f.phone.trim(),
              province: f.province,
              municipality: f.municipality,
              address: f.address.trim(),
              partner_code: f.partner_code.trim().toUpperCase(),
              affiliate_referral_code: f.affiliate_referral_code.trim().toUpperCase(),
              user_category: "vendedor",
            },
          },
        });
        if (error) throw error;
        if (data.session && data.user) await goHome(data.user.id);
        else setSent(true);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Ocorreu um erro.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto max-w-md space-y-5">
        <Link to="/" className="font-display text-xl font-black">
          Bazar do <span className="text-primary">Bié</span>
        </Link>
        {recovering ? <SellerPasswordRecovery onReturn={() => { setRecovering(false); setMode("login"); setF((current) => ({ ...current, password: "", confirm_password: "" })); }} /> : sent ? (
          <div className="rounded-2xl border border-border bg-card p-5">
            <h1 className="font-display text-xl font-black">Verifique o seu email</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Enviámos um link de confirmação para <b>{f.email}</b>. Abra-o para ativar a conta e depois entre.
            </p>
            <button onClick={() => { setSent(false); setMode("login"); }} className="mt-4 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">
              Ir para entrar
            </button>
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-3 rounded-2xl border border-border bg-card p-5">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-secondary p-1">
              {(["login", "signup"] as const).map((m) => (
                <button
                  type="button"
                  key={m}
                  onClick={() => setMode(m)}
                  className={`rounded-lg py-2 text-sm font-semibold ${mode === m ? "bg-primary text-primary-foreground" : ""}`}
                >
                  {m === "login" ? "Entrar" : "Criar conta"}
                </button>
              ))}
            </div>
            {mode === "signup" && (
              <>
                <input required className={inputCls} placeholder="Nome completo" value={f.full_name} onChange={up("full_name")} />
                <input className={inputCls} placeholder="Nome da loja (opcional)" value={f.store_name} onChange={up("store_name")} />
                <input required type="tel" className={inputCls} placeholder="Telefone (ex: 923 000 000)" value={f.phone} onChange={up("phone")} />
                <ProvinceMunicipalitySelect
                  municipalities={municipalities ?? []}
                  provinceLabel="Província"
                  municipalityLabel="Município"
                  className={inputCls}
                  value={f.municipality}
                  onChange={(municipality) => setF((current) => ({ ...current, municipality }))}
                  onProvinceChange={(province) => setF((current) => ({ ...current, province }))}
                />
                <input required className={inputCls} placeholder="Endereço / bairro" value={f.address} onChange={up("address")} />
                <label className="block space-y-1 text-sm font-semibold">Código de parceiro (opcional)
                  <input className={inputCls} placeholder="Ex.: BIE2026-P01" value={f.partner_code} onChange={up("partner_code")} autoComplete="off" />
                  <span className="text-xs font-normal text-muted-foreground">Podes criar a conta sem código.</span>
                </label>
                <label className="block space-y-1 text-sm font-semibold">Código de convite de afiliado (opcional)
                  <input className={inputCls} placeholder="Código de recrutamento" value={f.affiliate_referral_code} onChange={up("affiliate_referral_code")} autoComplete="off" />
                  <span className="text-xs font-normal text-muted-foreground">Este código identifica quem te convidou para o Programa de Afiliados. Não altera a atribuição das vendas.</span>
                </label>
              </>
            )}
            <input required type="email" className={inputCls} placeholder="Email" value={f.email} onChange={up("email")} autoComplete="email" />
            <input required type="password" className={inputCls} placeholder="Palavra-passe" value={f.password} onChange={up("password")} autoComplete={mode === "login" ? "current-password" : "new-password"} />
            {mode === "login" && <Button type="button" variant="link" disabled={busy} className="h-11 px-0" onClick={() => setRecovering(true)}>Esqueceu a palavra-passe?</Button>}
            {mode === "signup" && <input required type="password" className={inputCls} placeholder="Confirmar palavra-passe" value={f.confirm_password} onChange={up("confirm_password")} autoComplete="new-password" />}
            <button disabled={busy} className="h-11 w-full rounded-xl bg-primary font-bold text-primary-foreground disabled:opacity-50">
              {busy ? "Aguarde…" : mode === "login" ? "Entrar" : "Criar conta de vendedor"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
