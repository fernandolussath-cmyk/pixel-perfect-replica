import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ProductOption } from "@/lib/product-options";

export function ProductOptionsEditor({ value, onChange, disabled = false }: { value: ProductOption[]; onChange: (value: ProductOption[]) => void; disabled?: boolean }) {
  return <div className="min-w-0 space-y-3 sm:col-span-2">
    <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-bold">Opções do produto ({value.length}/10)</h3>
      <Button type="button" variant="outline" size="sm" disabled={disabled || value.length >= 10} onClick={() => onChange([...value, { id: crypto.randomUUID(), name: "", price: 0 }])}><Plus className="h-4 w-4" /> Adicionar opção</Button>
    </div>
    {value.map((option, index) => <div key={option.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,0.7fr)_auto] items-end gap-2">
      <label className="min-w-0 space-y-1 text-sm font-medium">Opção {index + 1}<input required disabled={disabled} maxLength={80} value={option.name} placeholder="Ex.: 128 GB" className="h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-base" onChange={(event) => onChange(value.map((entry) => entry.id === option.id ? { ...entry, name: event.target.value } : entry))} /></label>
      <label className="min-w-0 space-y-1 text-sm font-medium">Preço (Kz)<input required disabled={disabled} type="number" min="0" max="1000000000" step="0.01" value={option.price} className="h-11 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-base" onChange={(event) => onChange(value.map((entry) => entry.id === option.id ? { ...entry, price: Number(event.target.value) } : entry))} /></label>
      <Button type="button" variant="ghost" size="icon" disabled={disabled} aria-label={`Remover opção ${index + 1}`} title={`Remover opção ${index + 1}`} onClick={() => onChange(value.filter((entry) => entry.id !== option.id))}><Trash2 className="h-4 w-4" /></Button>
    </div>)}
    {value.length > 0 && <p className="text-xs text-muted-foreground">O stock total é partilhado por todas as opções.</p>}
  </div>;
}