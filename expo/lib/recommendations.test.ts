import { expect, test } from "bun:test";

import { addInterest, emptyProfile, INTEREST_TTL, rankProducts, readProfile } from "./recommendations";

const now = Date.parse("2026-12-22T12:00:00Z");
const product = (id: string, categorySlug: string, province = "Bié", municipality = "Kuito") => ({
  id,
  categorySlug,
  province,
  municipality,
  soldCount: 0,
  createdAt: "2026-06-01T00:00:00Z",
});

test("a category the person chose comes before the others", () => {
  const profile = addInterest(emptyProfile("s"), "calcados", now);
  const ranked = rankProducts([product("a", "moveis"), product("b", "calcados"), product("c", "moveis")], profile, now);
  expect(ranked[0]?.id).toBe("b");
});

test("products from the chosen province and municipality come first", () => {
  const profile = { ...emptyProfile("s"), province: "Huambo", municipality: "Huambo", locationAt: now };
  const ranked = rankProducts([product("a", "x"), product("b", "x", "Huambo", "Huambo")], profile, now);
  expect(ranked[0]?.id).toBe("b");
});

test("interests older than 30 days are forgotten", () => {
  const stale = JSON.stringify({ version: 1, seed: "s", interests: [{ category: "calcados", at: now - INTEREST_TTL - 1 }], province: "", municipality: "", locationAt: 0 });
  expect(readProfile(stale, now, "s").interests).toHaveLength(0);
});

test("older listings stay in the list", () => {
  const old = { ...product("old", "x"), createdAt: "2020-01-01T00:00:00Z" };
  expect(rankProducts([old, product("new", "x")], emptyProfile("s"), now)).toHaveLength(2);
});
