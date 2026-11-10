import { useEffect, useMemo, useState } from "react";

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
  const provinces = useMemo(
    () => [...new Set(municipalities.map((item) => item.province))].sort((a, b) => a.localeCompare(b, "pt")),
    [municipalities],
  );
  const [province, setProvince] = useState("");

  useEffect(() => {
    if (!value) return;
    const match = municipalities.find((item) => item.name === value);
    if (match && match.province !== province) {
      setProvince(match.province);
      onProvinceChange?.(match.province);
    }
  }, [value, municipalities, province, onProvinceChange]);

  const provinceMunicipalities = municipalities
    .filter((item) => item.province === province)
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
            setProvince(next);
            onProvinceChange?.(next);
            onChange("");
          }}
        >
          <option value="">Selecionar província</option>
          {provinces.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>
      <label className="block space-y-1 text-sm font-semibold">
        {municipalityLabel}
        <select
          required={required}
          disabled={disabled || !province}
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
