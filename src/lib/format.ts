export function formatKz(value: number | string | null | undefined): string {
  const n = typeof value === "string" ? Number(value) : (value ?? 0);
  if (!Number.isFinite(n)) return "0 Kz";
  return `${new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 0 }).format(n)} Kz`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-PT", { day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-PT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export const PRODUCT_STATUS_LABEL: Record<string, string> = {
  pendente: "Pendente",
  aprovado: "Aprovado",
  rejeitado: "Rejeitado",
  vendido: "Vendido",
  suspenso: "Suspenso",
};

export const COMMISSION_STATUS_LABEL: Record<string, string> = {
  pendente: "Pendente",
  em_analise: "Pagamento em análise",
  pago: "Pago",
  rejeitado: "Rejeitado",
};

export function whatsappLink(phone: string, message: string): string {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = digits.slice(1);
  // Most Angolan mobile numbers are stored locally as 9 digits; WhatsApp
  // requires the international country code when opening a wa.me link.
  if (digits.length === 9 && digits.startsWith("9")) digits = `244${digits}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
