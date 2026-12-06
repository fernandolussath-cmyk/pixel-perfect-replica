// Browser-safe ranking; no account, contact details or precise location is stored.
export const RECOMMENDATION_KEY = "bazar-recommendations-v1";
export const INTEREST_TTL = 30 * 24 * 60 * 60 * 1000;
export type Interest = { category: string; at: number };
export type RecommendationProfile = {
  version: 1;
  seed: string;
  interests: Interest[];
  province: string;
  municipality: string;
  locationAt: number;
};
export type RecommendableProduct = {
  id: string;
  created_at: string;
  sold_count: number;
  categories: { slug: string } | null;
  sellers: { municipality: string; province: string | null } | null;
};
export function emptyProfile(seed = "visitor"): RecommendationProfile {
  return { version: 1, seed, interests: [], province: "", municipality: "", locationAt: 0 };
}
export function readProfile(raw: string | null, now: number, seed: string): RecommendationProfile {
  try {
    const value = JSON.parse(raw ?? "null");
    if (!value || value.version !== 1) return emptyProfile(seed);
    const recentLocation = typeof value.locationAt === "number" && value.locationAt <= now && now - value.locationAt < INTEREST_TTL;
    return {
      version: 1,
      seed: typeof value.seed === "string" ? value.seed.slice(0, 80) : seed,
      interests: (Array.isArray(value.interests) ? value.interests : [])
        .filter((i: Interest) => i && typeof i.category === "string" && i.category.length <= 100 && typeof i.at === "number" && i.at <= now && now - i.at < INTEREST_TTL).slice(-100),
      province: recentLocation && typeof value.province === "string" ? value.province.slice(0, 100) : "",
      municipality: recentLocation && typeof value.municipality === "string" ? value.municipality.slice(0, 100) : "",
      locationAt: recentLocation ? value.locationAt : 0,
    };
  } catch { return emptyProfile(seed); }
}
export function addInterest(profile: RecommendationProfile, category: string, now: number): RecommendationProfile {
  if (!category) return profile;
  return { ...profile, interests: [...profile.interests.filter(i => now - i.at < INTEREST_TTL), { category: category.slice(0, 100), at: now }].slice(-100) };
}
function normalize(value: string | null) {
  return (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt");
}
function variety(id: string, seed: string) {
  let hash = 2166136261;
  for (const char of `${seed}:${id}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return (hash >>> 0) / 4294967296;
}
export function rankProducts<T extends RecommendableProduct>(products: readonly T[], profile: RecommendationProfile, now: number): T[] {
  const weights = new Map<string, number>();
  for (const interest of profile.interests) {
    const age = now - interest.at;
    if (age < 0 || age >= INTEREST_TTL) continue;
    weights.set(interest.category, (weights.get(interest.category) ?? 0) + Math.exp(-age / (7 * 86400000)));
  }
  const locationActive = now - profile.locationAt < INTEREST_TTL;
  const scored = products.map(product => {
    const category = Math.min(6, weights.get(product.categories?.slug ?? "") ?? 0) * 12;
    const province = locationActive && profile.province && normalize(profile.province) === normalize(product.sellers?.province ?? "") ? 15 : 0;
    const municipality = province && profile.municipality && normalize(profile.municipality) === normalize(product.sellers?.municipality ?? "") ? 12 : 0;
    const age = Math.max(0, now - Date.parse(product.created_at));
    const freshness = Number.isFinite(age) ? 4 * Math.exp(-age / (14 * 86400000)) : 0;
    const popularity = Math.min(5, Math.log1p(Math.max(0, product.sold_count)));
    return { product, score: category + province + municipality + freshness + popularity + variety(product.id, profile.seed) * 8 };
  });
  scored.sort((a, b) => b.score - a.score || a.product.id.localeCompare(b.product.id));
  // Every fifth slot explores another category, rather than trapping visitors in one interest.
  const remaining = [...scored];
  const result: T[] = [];
  while (remaining.length) {
    const previous = result.at(-1)?.categories?.slug;
    const alternative = result.length % 5 === 4 ? remaining.findIndex(item => item.product.categories?.slug !== previous) : 0;
    const [next] = remaining.splice(Math.max(0, alternative), 1);
    if (next) result.push(next.product);
  }
  return result;
}