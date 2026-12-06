import { describe, expect, it } from "bun:test";
import { addInterest, emptyProfile, INTEREST_TTL, rankProducts, readProfile, type RecommendableProduct } from "../src/lib/recommendations";

const now = Date.parse("2026-12-06T00:47:00Z");
function product(id: string, category: string, date = "2026-12-01", province = "Huambo", municipality = "Huambo"): RecommendableProduct {
  return { id, categories: { slug: category }, created_at: date, sold_count: 0, sellers: { province, municipality } };
}
describe("Local catalog recommendations", () => {
  it("prioritizes a visited category over a newer unrelated listing", () => {
    const profile = addInterest(emptyProfile("test"), "telefones", now);
    expect(rankProducts([product("new", "roupa", "2026-12-06"), product("old", "telefones", "2025-01-01")], profile, now)[0]?.id).toBe("old");
  });
  it("prioritizes the explicitly selected province and municipality, including accents", () => {
    const profile = { ...emptyProfile(), province: "Bié", municipality: "Kuito", locationAt: now };
    expect(rankProducts([product("far", "roupa"), product("near", "roupa", "2025-01-01", "Bie", "Kuito")], profile, now)[0]?.id).toBe("near");
  });
  it("does not require a logged-in account or default to publication order", () => {
    const items = Array.from({ length: 20 }, (_, i) => product(String(i), "roupa", "2026-12-06"));
    const sorted = rankProducts(items, emptyProfile("anonymous"), now);
    expect(sorted.map(p => p.id)).not.toEqual(items.map(p => p.id));
    expect(rankProducts(items, emptyProfile("anonymous"), now)).toEqual(sorted);
  });
  it("explores another category in the fifth slot without dropping or duplicating products", () => {
    const items = [...Array.from({ length: 8 }, (_, i) => product(String(i), "telefones")), product("other", "roupa")];
    const sorted = rankProducts(items, addInterest(emptyProfile(), "telefones", now), now);
    expect(sorted[4]?.id).toBe("other");
    expect(new Set(sorted.map(p => p.id)).size).toBe(9);
    expect(sorted).toHaveLength(9);
  });
  it("expires interests and location after 30 days and limits storage to 100 category signals", () => {
    const profile = { ...emptyProfile(), interests: Array.from({ length: 120 }, () => ({ category: "telefones", at: now })), province: "Bié", municipality: "Kuito", locationAt: now - INTEREST_TTL };
    expect(readProfile(JSON.stringify(profile), now, "seed").interests).toHaveLength(100);
    expect(readProfile(JSON.stringify(profile), now, "seed").province).toBe("");
    expect(readProfile(JSON.stringify(profile), now + INTEREST_TTL, "seed").interests).toHaveLength(0);
  });
  it("ignores corrupt and future-dated storage and resetting removes personalization", () => {
    expect(readProfile("{bad", now, "seed")).toEqual(emptyProfile("seed"));
    const profile = addInterest(emptyProfile("seed"), "telefones", now + 1);
    expect(readProfile(JSON.stringify(profile), now, "seed").interests).toHaveLength(0);
    expect(emptyProfile("seed").interests).toHaveLength(0);
    expect(emptyProfile("seed").province).toBe("");
  });
  it("preserves the input and every item for empty or unknown categories", () => {
    const items = [product("a", ""), { ...product("b", ""), categories: null }];
    const original = [...items];
    expect(rankProducts(items, emptyProfile(), now)).toHaveLength(2);
    expect(items).toEqual(original);
    expect(rankProducts([], emptyProfile(), now)).toEqual([]);
  });
});