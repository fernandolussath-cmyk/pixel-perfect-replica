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
  const facebookUrl = "https://www.facebook.com/visionario19";
  const instagramSearchUrl = "https://www.google.com/search?q=site%3Ainstagram.com+%22Am%C3%A2ndio+Lussati%22";

  return (
    <footer className="mt-16 border-t border-border bg-card">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[1.4fr_1fr] lg:py-14">
        <div className="space-y-4">
          <Link to="/" className="inline-flex items-center gap-3">
            <img src="/bazar-do-bie-logo.svg" alt="Logótipo Bazar do Bié" className="h-11 w-11 shrink-0 rounded-2xl object-contain" />
            <span className="font-display text-xl font-black tracking-tight">Bazar do <span className="text-primary">Bié</span></span>
          </Link>
          <p className="max-w-xl text-sm leading-6 text-muted-foreground">
            Bazar do Bié — Comércio e serviços digitais em Angola. Nascemos no Bié, a nossa base atual; Huambo é o primeiro mercado de expansão. A disponibilidade depende da localidade e a expansão operacional é gradual.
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
          {data?.contact_email && <a href={`mailto:${data.contact_email}`} className="inline-block text-sm font-medium text-primary hover:underline">{data.contact_email}</a>}
        </div>
      </div>

      <div className="border-t border-emerald-800/70 bg-gradient-to-r from-emerald-950 via-emerald-900 to-green-950 text-emerald-50">
        <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-6 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="order-3 text-center text-xs leading-5 text-emerald-100/70 lg:order-1 lg:text-left">
            <p>© {new Date().getFullYear()} <span className="font-semibold text-emerald-50">Bazar do Bié</span>. Todos os direitos reservados.</p>
            <p className="mt-1">Feito para aproximar compradores e vendedores locais.</p>
          </div>

          <div className="order-1 flex items-center justify-center gap-3 lg:order-2 lg:justify-start">
            <div className="flex w-20 shrink-0 items-center justify-center">
              <img
                src="/amandio-lussati.jpg"
                alt="Fotografia original de Amândio Lussati"
                className="block h-auto max-h-24 w-full object-contain"
                loading="lazy"
                width={640}
                height={640}
              />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-300">Desenvolvimento e inovação</p>
              <p className="mt-0.5 font-display text-base font-extrabold tracking-tight text-emerald-50 sm:text-lg">Amândio Lussati</p>
              <p className="text-xs leading-5 text-emerald-100/70">Especialista em IA Generativa, certificado pelo Google e Engenharia de software</p>
            </div>
          </div>

          <div className="order-2 flex flex-wrap items-center justify-center gap-2 lg:order-3 lg:justify-end">
            <a href={facebookUrl} target="_blank" rel="noreferrer" aria-label="Facebook de Amândio Lussati" className="inline-flex items-center gap-2 rounded-xl border border-emerald-100/20 bg-emerald-950/30 px-3 py-2 text-xs font-semibold text-emerald-50 transition hover:border-emerald-300/50 hover:text-emerald-200">
              <Facebook className="h-4 w-4" /> Facebook
            </a>
            <a href={instagramUrl || instagramSearchUrl} target="_blank" rel="noreferrer" aria-label="Instagram de Amândio Lussati" className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-xs font-semibold text-foreground transition hover:border-primary/40 hover:text-primary">
              <Instagram className="h-4 w-4" /> Instagram
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
