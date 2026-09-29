import { useSiteSettings } from "@/lib/queries";
import { Link } from "@tanstack/react-router";

export function SiteFooter() {
  const { data } = useSiteSettings();
  return (
    <footer className="mt-12 border-t border-border/60 bg-card/40">
      <div className="mx-auto max-w-6xl space-y-2 px-4 py-8 text-sm">
        <p className="font-display text-lg font-black">Bazar do Bié</p>
        <p className="text-muted-foreground">Compra e venda de diversos produtos.</p>
        <p className="text-muted-foreground">
          {data?.delivery_note ?? "Entregas em locais públicos/combinados entre comprador e vendedor."}
        </p>
        <p className="pt-2">Desenvolvido por Amândio Lusati</p>
        <Link to="/admin/login" className="inline-flex pt-1 text-xs text-muted-foreground transition hover:text-primary">
          Acesso do administrador
        </Link>
        {data?.contact_email && (
          <a href={`mailto:${data.contact_email}`} className="text-primary">
            {data.contact_email}
          </a>
        )}
      </div>
    </footer>
  );
}

