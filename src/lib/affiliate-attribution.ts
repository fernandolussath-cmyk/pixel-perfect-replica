const ATTRIBUTION_PREFIX = "bazar-bie-affiliate:";
const VISITOR_KEY = "bazar-bie-affiliate-visitor-v1";
const ATTRIBUTION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export function getAffiliateVisitorKey(): string {
  if (typeof window === "undefined") return "";
  try {
    let value = window.localStorage.getItem(VISITOR_KEY);
    if (!value) {
      value = typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : "visitor-" + Date.now() + "-" + Math.random().toString(36).slice(2);
      window.localStorage.setItem(VISITOR_KEY, value);
    }
    return value;
  } catch {
    return "";
  }
}

export function saveAffiliateProductAttribution(productId: string, code: string): void {
  if (typeof window === "undefined" || !productId || !code) return;
  try {
    window.localStorage.setItem(ATTRIBUTION_PREFIX + productId, JSON.stringify({
      code: code.trim().toUpperCase(),
      clickedAt: Date.now(),
    }));
  } catch {
    // The purchase flow remains available when browser storage is disabled.
  }
}

export function getProductAffiliateCode(productId: string): string | null {
  if (typeof window === "undefined" || !productId) return null;
  try {
    const raw = window.localStorage.getItem(ATTRIBUTION_PREFIX + productId);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { code?: unknown; clickedAt?: unknown };
    const code = typeof parsed.code === "string" ? parsed.code.trim().toUpperCase() : "";
    const clickedAt = Number(parsed.clickedAt);
    if (!/^[A-Z0-9-]{6,24}$/.test(code) || !Number.isFinite(clickedAt)
      || Date.now() - clickedAt > ATTRIBUTION_MAX_AGE_MS || clickedAt > Date.now() + 60_000) {
      window.localStorage.removeItem(ATTRIBUTION_PREFIX + productId);
      return null;
    }
    return code;
  } catch {
    return null;
  }
}
