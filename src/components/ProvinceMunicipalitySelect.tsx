import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

type MunicipalityOption = { id: string; name: string; province: string };

type ProvinceMunicipalitySelectProps = {
  municipalities: MunicipalityOption[];
  value: string;
  onChange: (municipality: string) => void;
  onProvinceChange?: (province: string) => void;
  className?: string;
  required?: boolean;
  disabled?: boolean;
  provinceLabel?: string;
  municipalityLabel?: string;
};

/** Selects a province first, then only the municipalities belonging to it. */
export function ProvinceMunicipalitySelect({
  municipalities,
  value,
  onChange,
  onProvinceChange,
  className = "h-11 w-full rounded-xl border border-border bg-card px-3 text-sm outline-none focus:border-primary",
  required = true,
  disabled = false,
  provinceLabel = "Província",
  municipalityLabel = "Município",
}: ProvinceMunicipalitySelectProps) {
  const [province, setProvince] = useState("");
  const availability = useQuery({
    queryKey: ["province-availability"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("province_availability").select("province,enabled");
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 60_000,
  });
  const disabledProvinces = useMemo(() => new Set((availability.data ?? []).filter((row: any) => !row.enabled).map((row: any) => row.province)), [availability.data]);
  const provinces = useMemo(
    () => [...new Set(municipalities.map((item) => item.province))].filter((name) => !disabledProvinces.has(name) || name === province).sort((a, b) => a.localeCompare(b, "pt")),
    [municipalities, disabledProvinces, province],
  );

  useEffect(() => {
    if (!value) return;
    const match = municipalities.find((item) => item.name === value);
    if (match && match.province !== province) {
      setProvince(match.province);
    }
  }, [value, municipalities, province, onProvinceChange]);

  const provinceMunicipalities = municipalities
    .filter((item) => item.province === province && !disabledProvinces.has(province))
    .sort((a, b) => a.name.localeCompare(b.name, "pt"));

  return (
    <div className="grid gap-3">
      <label className="block space-y-1 text-sm font-semibold">
        {provinceLabel}
        <select
          required={required}
          disabled={disabled}
          className={className}
          value={province}
          onChange={(event) => {
            const next = event.target.value;
            if (disabledProvinces.has(next)) return;
            setProvince(next);
            onProvinceChange?.(next);
            onChange("");
          }}
        >
          <option value="">Selecionar província</option>
          {availability.isLoading && <option disabled>A verificar disponibilidade…</option>}
          {availability.isError && <option disabled>Disponibilidade indisponível — tenta novamente</option>}
          {provinces.map((item) => <option key={item} value={item}>{item}{disabledProvinces.has(item) ? " (indisponível)" : ""}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm font-semibold">
        {municipalityLabel}
        <select
          required={required}
          disabled={disabled || !province || disabledProvinces.has(province)}
          className={className}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">{province ? "Selecionar município" : "Escolhe primeiro a província"}</option>
          {value && !provinceMunicipalities.some((item) => item.name === value) && (
            <option value={value}>{value} (localização existente)</option>
          )}
          {provinceMunicipalities.map((item) => (
            <option key={item.id} value={item.name}>{item.name}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
