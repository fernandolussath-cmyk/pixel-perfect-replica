import { kz } from "@/lib/format";

/** The catalogue's price line, worded as on the website. */
export function servicePriceLabel(startingPrice: number | null | undefined): string {
  return typeof startingPrice === "number" ? `A partir de ${kz(startingPrice)}` : "Preço sob consulta";
}
