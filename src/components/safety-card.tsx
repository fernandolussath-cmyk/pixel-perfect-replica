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
        <img src="/bazar-do-bie-logo.svg" alt="Bazar do Bié" className="h-8 w-8 object-contain" />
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
