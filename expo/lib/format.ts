/** "12 500 Kz": whole kwanzas, thousands apart, as prices are written in Angola. */
export function kz(value: number): string {
  const whole = Math.round(value);
  const digits = String(Math.abs(whole)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
  return `${whole < 0 ? "-" : ""}${digits}\u00a0Kz`;
}

export function shortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const months = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
}
