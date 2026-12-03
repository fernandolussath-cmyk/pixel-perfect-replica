import { buyerContactNumbers, type BuyerOrderContact } from "@/lib/buyer-contact";

export function BuyerContactDetails({ contact }: { contact: BuyerOrderContact }) {
  const numbers = buyerContactNumbers(contact);
  return <div className="space-y-1 text-sm">
    {numbers.length ? numbers.map(({ kind, phone }) => <p key={kind}>
      <span className="text-muted-foreground">{kind === "primary" ? "WhatsApp / telefone principal: " : "Telefone alternativo: "}</span>
      <a href={`tel:${phone}`} className="break-all underline">{phone}</a>
    </p>) : <p className="text-muted-foreground">Telefone não indicado</p>}
  </div>;
}