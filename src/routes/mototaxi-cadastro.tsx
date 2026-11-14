import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { NOINDEX } from "@/lib/seo";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/use-session";
import { useMunicipalities } from "@/lib/queries";
import { ProvinceMunicipalitySelect } from "@/components/ProvinceMunicipalitySelect";
import { getMyPassengerProfile, getMyMototaxiPhotoUrl, saveMyPassengerProfile } from "@/lib/mototaxi.functions";
import { useServerFn } from "@tanstack/react-start";
import { Camera, Loader2, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/mototaxi-cadastro")({
  head: () => ({ meta: [{ title: "Cadastro de Passageiro — Bazar do Bié" }, NOINDEX] }),

  component: MototaxiPassengerSignup,
});

const inputCls = "h-11 w-full rounded-xl border border-border bg-card px-3 text-sm outline-none focus:border-primary";

function MototaxiPassengerSignup() {
  const navigate = useNavigate();
  const { user, loading } = useSession();
  const { data: municipalities } = useMunicipalities();
  const runSave = useServerFn(saveMyPassengerProfile);
  const runGetProfile = useServerFn(getMyPassengerProfile);
  const runGetPhoto = useServerFn(getMyMototaxiPhotoUrl);
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [existingPhotoPath, setExistingPhotoPath] = useState<string | null>(null);
  const [f, setF] = useState({
    fullName: "",
    phone: "",
    province: "Bié",
    municipality: "Kuito",
    biNumber: "",
    email: "",
    password: "",
    confirmPassword: "",
    terms: false,
    partnerCode: "",
  });

  useEffect(() => {
    if (!user) return;
    const metadata = user.user_metadata ?? {};
    setF(current => ({ ...current, fullName: current.fullName || String(metadata["full_name"] ?? ""), phone: current.phone || String(metadata["phone"] ?? ""), province: String(metadata["province"] ?? current.province), municipality: String(metadata["municipality"] ?? current.municipality) }));
    runGetProfile().then(async (profile) => {
      if (!profile) return;
      setF(v => ({ ...v, fullName: profile.full_name, phone: profile.phone, province: profile.province || String(metadata["province"] ?? "Bié"), municipality: profile.municipality || String(metadata["municipality"] ?? "Kuito"), biNumber: profile.bi_number, terms: !!profile.terms_accepted_at }));
      setExistingPhotoPath(profile.photo_path);
      if (profile.photo_path) {
        try {
          const result = await runGetPhoto({ data: { path: profile.photo_path } });
          setPreview(result.url);
        } catch {
          // A fotografia existente continua preservada mesmo que a pré-visualização expire.
        }
      }
    }).catch(() => {});
  }, [user?.id]);

  function update(key: keyof typeof f, value: string | boolean) {
    setF((v) => ({ ...v, [key]: value }));
  }

  useEffect(() => {
    if (typeof window === "undefined") return;
    const referralCode = new URLSearchParams(window.location.search).get("ref");
    if (referralCode) {
      setF((current) => ({
        ...current,
        partnerCode: current.partnerCode || referralCode.trim().toUpperCase(),
      }));
    }
  }, []);

  function choosePhoto(file?: File) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Escolhe uma fotografia em formato de imagem.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("A fotografia deve ter no máximo 5 MB.");
      return;
    }
    setPhoto(file);
    setPreview(URL.createObjectURL(file));
  }

  async function uploadPhoto(userId: string) {
    if (!photo) return null;
    const ext = photo.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${userId}/passageiro-${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from("mototaxi-profile-photos").upload(path, photo, {
      upsert: false,
      contentType: photo.type,
      cacheControl: "3600",
    });
    if (error) throw new Error("Não foi possível guardar a fotografia.");
    return path;
  }

  async function finish(userId: string) {
    if (f.fullName.trim().length < 3) throw new Error("Indica o nome completo.");
    if (f.phone.replace(/\\D/g, "").length < 9) throw new Error("Indica um telefone válido.");
    const normalizedBi = f.biNumber.trim().replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    if (!/^[A-Z0-9]{14}$/.test(normalizedBi)) throw new Error("O número do BI deve conter exatamente 14 caracteres.");
    if (!photo && !existingPhotoPath) throw new Error("A fotografia tipo passe é obrigatória.");
    if (!f.terms) throw new Error("Aceita as regras do serviço para continuar.");
    const photoPath = photo ? await uploadPhoto(userId) : existingPhotoPath;
    await runSave({
      data: {
        fullName: f.fullName.trim(),
        phone: f.phone.trim(),
        province: f.province,
        municipality: f.municipality,
        biNumber: normalizedBi,
        photoPath,
        termsAccepted: f.terms,
      },
    });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (user) {
        await finish(user.id);
        toast.success("Cadastro de passageiro guardado. O BI ficará pendente de verificação.");
        navigate({ to: "/mototaxi" });
        return;
      }

      if (!f.email.trim()) throw new Error("Indica um email.");
      if (f.password.length < 8) throw new Error("A palavra-passe deve ter pelo menos 8 caracteres.");
      if (f.password !== f.confirmPassword) throw new Error("As palavras-passe não coincidem.");
      if (!photo) throw new Error("A fotografia tipo passe é obrigatória.");
      if (!f.terms) throw new Error("Aceita as regras do serviço para continuar.");

      const { data, error } = await supabase.auth.signUp({
        email: f.email.trim(),
        password: f.password,
        options: {
          emailRedirectTo: `${window.location.origin}/mototaxi-cadastro?complete=1`,
          data: {
            full_name: f.fullName.trim(),
            phone: f.phone.trim(),
            province: f.province,
            municipality: f.municipality,
            partner_code: f.partnerCode.trim().toUpperCase(),
            user_category: "passageiro",
            passenger_registration_pending: true,
          },
        },
      });
      if (error) throw error;

      if (!data.session || !data.user) {
        toast.success("Conta criada. Confirma o email; depois serás encaminhado para concluir o cadastro de passageiro. Terás de anexar a fotografia e confirmar os dados.");
        return;
        return;
      }

      await finish(data.user.id);
      toast.success("Cadastro concluído. O BI ficará pendente de verificação.");
      navigate({ to: "/mototaxi" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível concluir o cadastro.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <div className="grid min-h-screen place-items-center"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  return (
    <div className="min-h-screen bg-background px-4 py-8">
      <div className="mx-auto max-w-lg space-y-5">
        <Link to="/mototaxi" className="font-display text-xl font-black">Bazar do <span className="text-primary">Bié</span> · Transportes</Link>
        <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4">
          <div className="flex items-center gap-2 font-bold"><ShieldCheck className="h-5 w-5 text-primary" /> Cadastro identificado</div>
          <p className="mt-1 text-sm text-muted-foreground">O BI e a fotografia ajudam a manter o serviço identificado. Estes dados não serão publicados para outros passageiros.</p>
        </div>

        <form onSubmit={submit} className="space-y-4 rounded-2xl border border-border bg-card p-5">
          <h1 className="font-display text-2xl font-black">Criar cadastro de passageiro</h1>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-semibold sm:col-span-2">Nome completo
              <input required className={inputCls} value={f.fullName} onChange={(e) => update("fullName", e.target.value)} placeholder="Nome completo" />
            </label>
            <label className="space-y-1 text-sm font-semibold">Telefone
              <input required type="tel" className={inputCls} value={f.phone} onChange={(e) => update("phone", e.target.value)} placeholder="+244 9xx xxx xxx" />
            </label>
            <div className="sm:col-span-2"><ProvinceMunicipalitySelect municipalities={municipalities ?? []} value={f.municipality} onChange={(municipality) => setF(current => ({...current, municipality}))} onProvinceChange={(province) => setF(current => ({...current, province}))} className={inputCls} provinceLabel="Província de residência" municipalityLabel="Município de residência"/></div>
            <label className="space-y-1 text-sm font-semibold">Número do BI
              <input required className={inputCls} value={f.biNumber} onChange={(e) => update("biNumber", e.target.value)} placeholder="Número do BI" />
            </label>
          </div>

          <label className="block space-y-2 text-sm font-semibold">
            Fotografia tipo passe
            <div className="flex items-center gap-4">
              <div className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-2xl border border-border bg-secondary">
                {preview ? <img src={preview} alt="Pré-visualização" className="h-full w-full object-cover" /> : <Camera className="h-8 w-8 text-muted-foreground" />}
              </div>
              <div>
                <input id="passenger-photo" type="file" accept="image/*" capture="user" className="hidden" onChange={(e) => choosePhoto(e.target.files?.[0])} />
                <label htmlFor="passenger-photo" className="inline-flex cursor-pointer rounded-xl border border-border bg-background px-3 py-2 text-sm font-bold">Escolher fotografia</label>
                <p className="mt-1 text-xs text-muted-foreground">Imagem até 5 MB.</p>
              </div>
            </div>
          </label>

          {!user && <>
            <label className="block space-y-1 text-sm font-semibold">Código de parceiro (opcional)
              <input className={inputCls} value={f.partnerCode} onChange={(e) => update("partnerCode", e.target.value)} placeholder="Ex.: BIE2026-P01" autoComplete="off" />
            </label>
            <label className="block space-y-1 text-sm font-semibold">Email
              <input required type="email" className={inputCls} value={f.email} onChange={(e) => update("email", e.target.value)} autoComplete="email" />
            </label>
            <label className="block space-y-1 text-sm font-semibold">Palavra-passe
              <input required type="password" minLength={8} className={inputCls} value={f.password} onChange={(e) => update("password", e.target.value)} autoComplete="new-password" />
            </label>
            <label className="block space-y-1 text-sm font-semibold">Confirmar palavra-passe
              <input required type="password" minLength={8} className={inputCls} value={f.confirmPassword} onChange={(e) => update("confirmPassword", e.target.value)} autoComplete="new-password" />
            </label>
          </>}

          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={f.terms} onChange={(e) => update("terms", e.target.checked)} className="mt-1 h-4 w-4" />
            <span>Aceito as regras de utilização do serviço de Transportes e a utilização dos meus dados para identificação e segurança da viagem.</span>
          </label>

          <button disabled={busy} className="h-12 w-full rounded-xl bg-primary font-bold text-primary-foreground disabled:opacity-50">
            {busy ? "A guardar…" : "Criar cadastro de passageiro"}
          </button>
          <p className="text-center text-xs text-muted-foreground">Já tens conta? <Link to="/auth" className="font-bold text-primary">Entrar</Link></p>
        </form>
      </div>
    </div>
  );
}
