import { useSiteSettings } from "@/lib/queries";
import { Facebook, Instagram, ShieldCheck } from "lucide-react";

const socialLinkClass =
  "inline-flex items-center gap-2 rounded-lg border border-border/70 px-3 py-2 text-sm text-muted-foreground transition hover:border-primary/50 hover:text-primary";

export function SiteFooter() {
  const { data } = useSiteSettings();

  return (
    <footer className="mt-12 border-t border-border/60 bg-card/40">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-9 sm:grid-cols-2 sm:items-start">
        <div className="space-y-3">
          <p className="font-display text-xl font-black">Bazar do Bié</p>
          <p className="max-w-md text-sm leading-6 text-muted-foreground">
            Compra e venda de diversos produtos na Província do Bié.
          </p>
          <p className="max-w-md text-sm leading-6 text-muted-foreground">
            {data?.delivery_note ?? "Entregas em locais públicos/combinados entre comprador e vendedor."}
          </p>
          {data?.contact_email && (
            <a href={`mailto:${data.contact_email}`} className="inline-block text-sm text-primary hover:underline">
              {data.contact_email}
            </a>
          )}
        </div>

        <div className="space-y-4 sm:text-right">
          <div>
            <p className="text-sm font-semibold">Desenvolvido por Amândio Lussati</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">
              Especialista em IA generativa certificado pelo Google.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 sm:justify-end">
            <a
              href="https://www.facebook.com/visionario19"
              target="_blank"
              rel="noopener noreferrer"
              className={socialLinkClass}
              aria-label="Facebook de Amândio Lussati"
            >
              <Facebook className="h-4 w-4" />
              Facebook: Amândio Lussati
            </a>
            <a
              href="https://www.instagram.com/amandiolussath/"
              target="_blank"
              rel="noopener noreferrer"
              className={socialLinkClass}
              aria-label="Instagram de Amândio Lussati"
            >
              <Instagram className="h-4 w-4" />
              Instagram: @amandiolussath
            </a>
          </div>

          <a
            href="/admin/login"
            className="inline-flex items-center gap-2 text-xs text-muted-foreground transition hover:text-primary"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Acesso do administrador
          </a>
        </div>
      </div>
      <div className="border-t border-border/50">
        <div className="mx-auto max-w-6xl px-4 py-4 text-xs text-muted-foreground">
          © {new Date().getFullYear()} Bazar do Bié. Todos os direitos reservados.
        </div>
      </div>
    </footer>
  );
}
