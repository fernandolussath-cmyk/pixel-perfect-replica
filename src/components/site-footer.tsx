import { useSiteSettings } from "@/lib/queries";
import officialLogo from "@/assets/bazar-do-bie-logo-oficial.png.asset.json";
import { Link, useLocation } from "@tanstack/react-router";
import { Facebook, Instagram, Music2 } from "lucide-react";
import { WhatsAppIcon } from "@/components/whatsapp-icon";

function socialUrl(value?: string | null) {
  if (!value) return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function SiteFooter() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const { data } = useSiteSettings();
  if (pathname !== "/") return null;
  const whatsappNumber = (data?.whatsapp ?? "").replace(/\D/g, "");
  const instagramUrl = socialUrl(data?.instagram_url);
  const facebookUrl = "https://www.facebook.com/visionario19";
  const instagramSearchUrl = "https://www.google.com/search?q=site%3Ainstagram.com+%22Am%C3%A2ndio+Lussati%22";

  return (
    <footer className="mt-12 border-t border-border bg-card pb-[calc(9rem+env(safe-area-inset-bottom))] md:pb-0">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[1.4fr_1fr] lg:py-14">
        <div className="space-y-4">
          <Link to="/" className="inline-flex items-center gap-3">
            <img src={officialLogo.url} alt="Logótipo Bazar do Bié" className="h-11 w-16 shrink-0 object-contain" loading="eager" decoding="async" />
            <span className="font-display text-xl font-black tracking-tight">Bazar do <span className="text-primary">Bié</span></span>
          </Link>
          <p className="max-w-xl text-sm leading-6 text-muted-foreground">
            Compras, serviços e entregas a partir do Bié. A plataforma está a expandir por etapas; confirma a disponibilidade na tua localidade.
          </p>
          <p className="max-w-xl text-xs leading-5 text-muted-foreground">
            {data?.delivery_note ?? "Combine a entrega diretamente com o vendedor e escolha um local seguro e conveniente."}
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Acompanhe-nos</p>
            <p className="mt-1 text-sm text-muted-foreground">Produtos, serviços e novidades.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {whatsappNumber ? (
              <a href={`https://wa.me/${whatsappNumber}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold transition hover:border-primary/50 hover:text-primary">
                <WhatsAppIcon className="h-4 w-4 shrink-0" /> WhatsApp
              </a>
            ) : (
              <span className="inline-flex items-center gap-2 rounded-xl border border-border/70 px-3 py-2 text-sm text-muted-foreground"><WhatsAppIcon className="h-4 w-4 shrink-0" /> WhatsApp · configurar</span>
            )}
            {instagramUrl ? (
              <a href={instagramUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold transition hover:border-primary/50 hover:text-primary">
                <Instagram className="h-4 w-4" /> Instagram
              </a>
            ) : (
              <a href={instagramSearchUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold transition hover:border-primary/50 hover:text-primary">
                <Instagram className="h-4 w-4" /> Instagram · Amândio Lussati
              </a>
            )}
            <a href={facebookUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold transition hover:border-primary/50 hover:text-primary">
              <Facebook className="h-4 w-4" /> Facebook
            </a>
            <a href="https://www.tiktok.com/@amandiolussath19" target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold transition hover:border-primary/50 hover:text-primary"><Music2 className="h-4 w-4" /> TikTok</a>
          </div>
          <Link to="/acompanhar-encomenda" className="inline-flex items-center text-sm font-semibold text-primary hover:underline">Acompanhar encomenda</Link>
          <div className="space-y-2 border-t border-border pt-4">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Contacto</p>
            <a href="mailto:info@bazardobie.shop" className="block text-sm font-medium text-foreground hover:text-primary hover:underline">
              info@bazardobie.shop
            </a>
            <a href="mailto:info@bazardobie.shop" className="inline-flex items-center justify-center rounded-xl border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground transition hover:border-primary/50 hover:text-primary">
              Enviar email
            </a>
          </div>
        </div>
      </div>

      <div className="border-t border-border bg-background">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-5 sm:px-6 sm:flex-row sm:items-center sm:justify-between md:pr-28">
          <p className="text-xs leading-5 text-muted-foreground">© {new Date().getFullYear()} Bazar do Bié. Todos os direitos reservados.</p>
          <div className="flex flex-col gap-1 sm:items-end">
            <a href="mailto:info@bazardobie.shop" className="text-xs font-medium text-muted-foreground hover:text-primary hover:underline">info@bazardobie.shop</a>
            <p className="text-sm leading-6 text-foreground">Desenvolvido por Amândio Lussati.</p>
          </div>
        </div>
      </div>
    </footer>
  );
}
