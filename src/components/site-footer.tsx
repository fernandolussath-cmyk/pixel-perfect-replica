import { useSiteSettings } from "@/lib/queries";
import { Link } from "@tanstack/react-router";
import { Facebook, Instagram, MessageCircle, Music2, Sparkles } from "lucide-react";

function socialUrl(value?: string | null) {
  if (!value) return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export function SiteFooter() {
  const { data } = useSiteSettings();
  const whatsappNumber = (data?.whatsapp ?? "").replace(/\D/g, "");
  const instagramUrl = socialUrl(data?.instagram_url);

  return (
    <footer className="mt-16 border-t border-border bg-card">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[1.4fr_1fr] lg:py-14">
        <div className="space-y-4">
          <Link to="/" className="inline-flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-primary font-display text-xl font-black text-primary-foreground shadow-lg shadow-primary/15">B</span>
            <span className="font-display text-xl font-black tracking-tight">Bazar do <span className="text-primary">Bié</span></span>
          </Link>
          <p className="max-w-xl text-sm leading-6 text-muted-foreground">
            Um espaço simples e acessível para descobrir produtos, apoiar vendedores locais e fazer bons negócios na província do Bié.
          </p>
          <p className="max-w-xl text-xs leading-5 text-muted-foreground">
            {data?.delivery_note ?? "Combine a entrega diretamente com o vendedor e escolha um local seguro e conveniente."}
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Acompanhe-nos</p>
            <p className="mt-1 text-sm text-muted-foreground">Novidades, contactos e actualizações da plataforma.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {whatsappNumber ? (
              <a href={`https://wa.me/${whatsappNumber}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold transition hover:border-primary/50 hover:text-primary">
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </a>
            ) : (
              <span className="inline-flex items-center gap-2 rounded-xl border border-border/70 px-3 py-2 text-sm text-muted-foreground"><MessageCircle className="h-4 w-4" /> WhatsApp · configurar</span>
            )}
            {instagramUrl ? (
              <a href={instagramUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm font-semibold transition hover:border-primary/50 hover:text-primary">
                <Instagram className="h-4 w-4" /> Instagram
              </a>
            ) : (
              <span className="inline-flex items-center gap-2 rounded-xl border border-border/70 px-3 py-2 text-sm text-muted-foreground"><Instagram className="h-4 w-4" /> Instagram · configurar</span>
            )}
            <span title="Link será adicionado quando for fornecido" className="inline-flex items-center gap-2 rounded-xl border border-border/70 px-3 py-2 text-sm text-muted-foreground"><Facebook className="h-4 w-4" /> Facebook · em breve</span>
            <span title="Link será adicionado quando for fornecido" className="inline-flex items-center gap-2 rounded-xl border border-border/70 px-3 py-2 text-sm text-muted-foreground"><Music2 className="h-4 w-4" /> TikTok · em breve</span>
          </div>
          {data?.contact_email && <a href={`mailto:${data.contact_email}`} className="inline-block text-sm font-medium text-primary hover:underline">{data.contact_email}</a>}
        </div>
      </div>

      <div className="border-t border-border/70 bg-background/60">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-5 text-xs text-muted-foreground sm:px-6 md:flex-row md:items-center md:justify-between">
          <p>© {new Date().getFullYear()} Bazar do Bié. Todos os direitos reservados.</p>
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
            <span className="inline-flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5 text-primary" /> Desenvolvido por <strong className="text-foreground">Amanda Lusato</strong></span>
            <span className="hidden sm:inline">·</span>
            <span>Inteligência Artificial e soluções digitais</span>
          </div>
          <Link to="/admin-login" className="font-semibold transition hover:text-primary">Acesso do administrador</Link>
        </div>
      </div>
    </footer>
  );
}
