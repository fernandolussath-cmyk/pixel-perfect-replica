export type AnonymousEventType = "product_view" | "category_select" | "cart_add";

export type AnonymousEvent = {
  event_type: AnonymousEventType;
  product_id: string | null;
  category_slug: string | null;
  created_at: string;
};

const VISITOR_KEY = "bazar:anonymous-visitor:v1";
const EVENTS_KEY = "bazar:anonymous-events:v1";
const MAX_LOCAL_EVENTS = 100;
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

function isBrowser() {
  return typeof window !== "undefined";
}

export function getAnonymousVisitorId(): string | null {
  if (!isBrowser()) return null;
  try {
    const existing = window.localStorage.getItem(VISITOR_KEY);
    if (existing && /^[0-9a-f-]{36}$/i.test(existing)) return existing;
    const created = window.crypto.randomUUID();
    window.localStorage.setItem(VISITOR_KEY, created);
    return created;
  } catch {
    return null;
  }
}

function readLocalEvents(): AnonymousEvent[] {
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(EVENTS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const cutoff = Date.now() - RETENTION_MS;
    return parsed.filter((item): item is AnonymousEvent =>
      !!item &&
      typeof item === "object" &&
      ["product_view", "category_select", "cart_add"].includes((item as AnonymousEvent).event_type) &&
      typeof (item as AnonymousEvent).created_at === "string" &&
      Date.parse((item as AnonymousEvent).created_at) >= cutoff
    ).slice(-MAX_LOCAL_EVENTS);
  } catch {
    return [];
  }
}

export function getLocalAnonymousEvents(): AnonymousEvent[] {
  return readLocalEvents();
}

export async function recordAnonymousEvent(
  event: Pick<AnonymousEvent, "event_type" | "product_id" | "category_slug">,
) {
  if (!isBrowser()) return;
  const visitorId = getAnonymousVisitorId();
  if (!visitorId) return;

  const nextEvent: AnonymousEvent = { ...event, created_at: new Date().toISOString() };
  try {
    const localEvents = [...readLocalEvents(), nextEvent].slice(-MAX_LOCAL_EVENTS);
    window.localStorage.setItem(EVENTS_KEY, JSON.stringify(localEvents));
  } catch {
    // Personalization is optional; storage failures must not interrupt shopping.
  }

  try {
    await fetch("/api/public/recommendation-events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ visitorId, ...event }),
      keepalive: true,
    });
  } catch {
    // Server-side history is best-effort; local recommendations remain available.
  }
}

export async function getServerAnonymousEvents(): Promise<AnonymousEvent[]> {
  const visitorId = getAnonymousVisitorId();
  if (!visitorId) return [];
  try {
    const response = await fetch(`/api/public/recommendation-events?visitorId=${encodeURIComponent(visitorId)}`);
    if (!response.ok) return [];
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== "object" || !Array.isArray((payload as { events?: unknown }).events)) return [];
    return (payload as { events: AnonymousEvent[] }).events;
  } catch {
    return [];
  }
}

export function clearAnonymousRecommendationHistory() {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(EVENTS_KEY);
    window.localStorage.removeItem(VISITOR_KEY);
  } catch {
    // Ignore browser storage restrictions.
  }
}

export function rankProductsForVisitor<T extends {
  id: string;
  categories?: { slug?: string | null } | null;
  created_at?: string | null;
  sold_count?: number | null;
}>(products: T[], events: AnonymousEvent[], excludedIds: string[] = []): T[] {
  const categoryScores = new Map<string, number>();
  const productScores = new Map<string, number>();
  const now = Date.now();

  for (const event of events) {
    const ageDays = Math.max(0, (now - Date.parse(event.created_at)) / 86_400_000);
    const decay = Math.exp(-ageDays / 21);
    const weight = event.event_type === "cart_add" ? 5 : event.event_type === "product_view" ? 2 : 3;
    if (event.category_slug) categoryScores.set(event.category_slug, (categoryScores.get(event.category_slug) ?? 0) + weight * decay);
    if (event.product_id) productScores.set(event.product_id, (productScores.get(event.product_id) ?? 0) + weight * decay);
  }

  return products
    .filter((product) => !excludedIds.includes(product.id))
    .map((product) => {
      const category = product.categories?.slug ?? "";
      const categoryScore = categoryScores.get(category) ?? 0;
      const directScore = productScores.get(product.id) ?? 0;
      const freshness = product.created_at ? Math.exp(-Math.max(0, now - Date.parse(product.created_at)) / (30 * 86_400_000)) : 0;
      const popularity = Math.log1p(Math.max(0, Number(product.sold_count ?? 0)));
      return { product, score: categoryScore * 3 + directScore * 0.25 + freshness * 0.35 + popularity * 0.08 };
    })
    .sort((a, b) => b.score - a.score)
    .map(({ product }) => product);
}
