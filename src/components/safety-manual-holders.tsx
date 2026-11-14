import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMunicipalities } from "@/lib/queries";
import { createManualSafetyHolder, setManualSafetyHolderStatus } from "@/lib/safety-card.functions";
import { manualHolderInputSchema, type ManualHolder, type ManualHolderInput } from "@/lib/safety-card.schemas";

const selectClass = "h-10 w-full rounded-md border border-input bg-background px-3";
const empty = {
  category: "passageiro" as "passageiro" | "motorista",
  fullName: "",
  biNumber: "",
  province: "",
  municipality: "",
  phone: "",
  vehicleType: "",
  vehicleMake: "",
  vehicleModel: "",
  vehicleColor: "",
  vehiclePlate: "",
  identityConfirmed: false,
  documentsConfirmed: false,
  approved: false,
};

export function ManualHolderForm({ onSaved }: { onSaved: () => Promise<unknown> }) {
  const save = useServerFn(createManualSafetyHolder);
  const municipalities = useMunicipalities();
  const [form, setForm] = useState(empty);
  const [busy, setBusy] = useState(false);
  const provinces = useMemo(
    () => [...new Set((municipalities.data ?? []).map((m) => m.province))].sort(),
    [municipalities.data],
  );
  const towns = (municipalities.data ?? []).filter((m) => m.province === form.province);
  const set = <K extends keyof typeof empty>(key: K, value: (typeof empty)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const isDriver = form.category === "motorista";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = manualHolderInputSchema.safeParse(form);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Confirma os dados.");
      return;
    }
    setBusy(true);
    try {
      await save({ data: { ...form, identityConfirmed: true } satisfies ManualHolderInput });
      toast.success("Titular presencial registado. Já podes emitir o cartão.");
      setForm(empty);
      await onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível registar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-4 rounded-md border border-border bg-card p-4">
      <p className="text-sm text-muted-foreground">
        Para pessoas sem smartphone nem conta. O registo só é feito depois de conferir o BI original presencialmente.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          Categoria
          <select className={selectClass} value={form.category} onChange={(e) => set("category", e.target.value as typeof form.category)}>
            <option value="passageiro">Passageiro</option>
            <option value="motorista">Motorista</option>
          </select>
        </label>
        <label className="space-y-1 text-sm">
          Nome completo
          <Input required value={form.fullName} onChange={(e) => set("fullName", e.target.value)} />
        </label>
        <label className="space-y-1 text-sm">
          Número do BI
          <Input required value={form.biNumber} onChange={(e) => set("biNumber", e.target.value)} />
        </label>
        <label className="space-y-1 text-sm">
          Telefone (opcional)
          <Input type="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} />
        </label>
        <label className="space-y-1 text-sm">
          Província
          <select required className={selectClass} value={form.province} onChange={(e) => setForm((f) => ({ ...f, province: e.target.value, municipality: "" }))}>
            <option value="">Escolher</option>
            {provinces.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-sm">
          Município
          <select required disabled={!form.province} className={selectClass} value={form.municipality} onChange={(e) => set("municipality", e.target.value)}>
            <option value="">Escolher</option>
            {towns.map((m) => (
              <option key={m.id}>{m.name}</option>
            ))}
          </select>
        </label>
      </div>
      {isDriver && (
        <div className="grid gap-3 sm:grid-cols-2">
          {(
            [
              ["vehicleType", "Tipo de veículo"],
              ["vehicleMake", "Marca"],
              ["vehicleModel", "Modelo"],
              ["vehicleColor", "Cor"],
              ["vehiclePlate", "Matrícula"],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="space-y-1 text-sm">
              {label}
              <Input required value={form[key]} onChange={(e) => set(key, e.target.value)} />
            </label>
          ))}
        </div>
      )}
      <div className="space-y-2 text-sm">
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={form.identityConfirmed} onChange={(e) => set("identityConfirmed", e.target.checked)} />
          Confirmo que conferi presencialmente o BI original e que corresponde ao titular.
        </label>
        {isDriver && (
          <>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={form.documentsConfirmed} onChange={(e) => set("documentsConfirmed", e.target.checked)} />
              Confirmo que conferi a carta de condução e os documentos do veículo.
            </label>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-1" checked={form.approved} onChange={(e) => set("approved", e.target.checked)} />
              Aprovo este motorista para identificação Bazar Seguro.
            </label>
          </>
        )}
      </div>
      <Button type="submit" disabled={busy}>
        Registar titular presencial
      </Button>
    </form>
  );
}

export function ManualHolderList({
  holders,
  activeHolderIds,
  busy,
  onIssue,
  onChanged,
}: {
  holders: ManualHolder[];
  activeHolderIds: Set<string>;
  busy: boolean;
  onIssue: (holder: string) => void;
  onChanged: () => Promise<unknown>;
}) {
  const setStatus = useServerFn(setManualSafetyHolderStatus);
  async function toggle(holder: ManualHolder) {
    const status = holder.status === "activo" ? "suspenso" : "activo";
    if (!window.confirm(status === "suspenso" ? "Suspender titular e bloquear o cartão activo?" : "Reactivar titular?")) return;
    try {
      await setStatus({ data: { holder: holder.id, status } });
      await onChanged();
      toast.success("Titular actualizado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível actualizar.");
    }
  }
  if (holders.length === 0) return <p className="text-muted-foreground">Ainda não há titulares presenciais.</p>;
  return (
    <div>
      {holders.map((h) => (
        <div key={h.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3">
          <div className="min-w-0">
            <p className="break-words font-semibold">{h.name}</p>
            <p className="text-sm text-muted-foreground">
              {h.category} · {h.municipality}, {h.province} · BI {h.bi_number}
              {h.phone ? ` · ${h.phone}` : ""}
            </p>
            {h.category === "motorista" && (
              <p className="text-sm text-muted-foreground">
                {h.vehicle_type} · {h.vehicle_make} {h.vehicle_model} · {h.vehicle_color} · {h.vehicle_plate}
              </p>
            )}
            <p className="text-sm font-bold text-primary">{h.status === "activo" ? "Activo" : "Suspenso"}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {h.status === "activo" && !activeHolderIds.has(h.id) && (
              <Button disabled={busy} onClick={() => onIssue(h.id)}>
                Emitir cartão
              </Button>
            )}
            <Button variant="outline" disabled={busy} onClick={() => void toggle(h)}>
              {h.status === "activo" ? "Suspender" : "Reactivar"}
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}
