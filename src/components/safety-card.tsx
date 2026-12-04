import officialLogo from "@/assets/bazar-do-bie-logo-oficial.png.asset.json";
import { QRCodeSVG } from "qrcode.react";
import { ShieldCheck } from "lucide-react";
import type { OwnerSafetyCard, PublicSafetyCard } from "@/lib/safety-card.schemas";
import "./safety-card.css";

export function safetyDate(value?: string) {
  return value ? new Date(value).toLocaleDateString("pt-AO", { timeZone: "Africa/Luanda" }) : "—";
}

export function SafetyCard({
  card,
  url,
  printTarget = false,
}: {
  card: OwnerSafetyCard;
  url: string;
  printTarget?: boolean;
}) {
  return (
    <article
      className={`safety-card ${printTarget ? "safety-print-target" : ""}`}
      aria-label={`Cartão de ${card.name}`}
    >
      <div className="flex items-center gap-2 border-b border-border pb-2">
        <img src={officialLogo.url} alt="Bazar do Bié" className="h-8 w-8 object-contain" />
        <div className="min-w-0 flex-1">
          <p className="safety-card-title">Bazar Seguro</p>
          <p className="text-muted-foreground">Bazar do Bié · Identificação digital</p>
        </div>
        <ShieldCheck className="h-5 w-5 shrink-0 text-primary" />
      </div>
      <div className="safety-card-details">
        <div className="min-w-0 space-y-1">
          <p className="safety-card-name">{card.name}</p>
          <p className="capitalize text-primary">{card.category}</p>
          <p className="break-words">{card.municipality || "Município não indicado"}</p>
          {card.category === "motorista" && (
            <p className="break-words">
              {[card.vehicle_make, card.vehicle_model, card.vehicle_color, card.vehicle_plate]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          <p className="font-bold">{card.status}</p>
        </div>
        <div className="safety-qr">
          <QRCodeSVG value={url} size={100} level="M" />
        </div>
      </div>
      <div className="safety-card-footer border-t border-border">
        <p className="font-bold">{card.public_code}</p>
        <p>
          Emissão: {safetyDate(card.issued_at)} · Validade: {safetyDate(card.expires_at)}
        </p>
      </div>
    </article>
  );
}

/** Abre uma folha de impressão isolada: só o cartão seleccionado é enviado para a impressora/PDF. */
export function printSafetyCard(element: HTMLElement | null) {
  if (!element) return;
  const popup = window.open("", "_blank", "width=900,height=650");
  if (!popup) {
    window.alert("Permite janelas pop-up para imprimir o cartão.");
    return;
  }
  const styles = [...document.querySelectorAll('link[rel="stylesheet"], style')]
    .map((node) => node.outerHTML)
    .join("\n");
  const card = element.cloneNode(true) as HTMLElement;
  card.classList.add("safety-print-target");
  popup.document.open();
  popup.document.write(`<!doctype html><html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cartão Bazar Seguro</title>${styles}<style>
    @page{size:85.6mm 54mm;margin:0}
    html,body{width:85.6mm!important;height:54mm!important;margin:0!important;padding:0!important;overflow:hidden!important;background:#fff!important}
    body{display:block!important}
    .safety-print-target{position:static!important;inset:auto!important;width:85.6mm!important;height:54mm!important;min-width:85.6mm!important;max-width:85.6mm!important;aspect-ratio:auto!important;margin:0!important;border-radius:0!important;box-sizing:border-box!important;break-after:avoid!important;page-break-after:avoid!important}
    @media print{html,body{width:85.6mm!important;height:54mm!important}}
  </style></head><body>${card.outerHTML}</body></html>`);
  popup.document.close();
  popup.onload = () => {
    popup.focus();
    popup.print();
    popup.onafterprint = () => popup.close();
  };
}

export function SafetyPublicDetails({ card }: { card: PublicSafetyCard }) {
  return (
    <dl className="grid gap-4 sm:grid-cols-2">
      {[
        ["Nome", card.name],
        ["Categoria", card.category],
        ["Município", card.municipality],
        ["Código do cartão", card.public_code],
        ["Emissão", safetyDate(card.issued_at)],
        ["Validade", safetyDate(card.expires_at)],
        ...(card.category === "motorista"
          ? [
              ["Marca / modelo", [card.vehicle_make, card.vehicle_model].filter(Boolean).join(" ")],
              ["Cor", card.vehicle_color],
              ["Matrícula", card.vehicle_plate],
            ]
          : []),
      ].map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-1 break-words font-semibold capitalize">{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
