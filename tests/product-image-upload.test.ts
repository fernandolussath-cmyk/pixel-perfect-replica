import { describe, expect, it } from "bun:test";
import { productImageEndpoint, sendProductImage } from "../src/lib/product-image-upload";
import { buyerOrderLineInput } from "../src/lib/buyer-order-input";
import { handleProductImageUpload } from "../src/lib/product-image-upload.server";

describe("product image endpoint authorization", () => {
  it("rejects missing bearer authentication with CORS on the error", async () => {
    const response = await handleProductImageUpload(new Request("https://bazardobie.shop/api/public/product-image", { method: "POST", headers: { Origin: "https://www.bazardobie.shop" } }));
    expect(response.status).toBe(401);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("https://www.bazardobie.shop");
  });
  it("handles the www preflight without performing a write", async () => {
    const response = await handleProductImageUpload(new Request("https://bazardobie.shop/api/public/product-image", { method: "OPTIONS", headers: { Origin: "https://www.bazardobie.shop" } }));
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");
  });
  it("denies untrusted cross-origin callers", async () => {
    const response = await handleProductImageUpload(new Request("https://bazardobie.shop/api/public/product-image", { method: "POST", headers: { Origin: "https://untrusted.example" } }));
    expect(response.status).toBe(403);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});

describe("product image transport", () => {
  const path = "owner/unique.jpg";
  it("keeps a successful upload and does not send twice", async () => {
    let fallback = 0;
    expect(await sendProductImage(path, { send: async () => Response.json({ path }), fallback: async () => { fallback++; } })).toBe(path);
    expect(fallback).toBe(0);
  });
  it("uses the owner-scoped fallback after failed fetch", async () => {
    let fallback = 0;
    expect(await sendProductImage(path, { send: async () => { throw new TypeError("Failed to fetch"); }, fallback: async () => { fallback++; } })).toBe(path);
    expect(fallback).toBe(1);
  });
  it("recovers a service failure using the same object path", async () => {
    expect(await sendProductImage(path, { send: async () => Response.json({ error: "unavailable" }, { status: 503 }), fallback: async () => {} })).toBe(path);
  });
  for (const status of [400, 401, 403, 413, 415]) {
    it(`never bypasses a denial (HTTP ${status})`, async () => {
      let fallback = 0;
      await expect(sendProductImage(path, { send: async () => Response.json({ error: "denied" }, { status }), fallback: async () => { fallback++; } })).rejects.toThrow("denied");
      expect(fallback).toBe(0);
    });
  }
  it("reports the storage failure without blaming image size or internet", async () => {
    await expect(sendProductImage(path, { send: async () => { throw new Error(); }, fallback: async () => { throw new Error("storage denied"); } })).rejects.toThrow("storage denied");
  });
  it("avoids a redirected POST on www and keeps preview requests same-origin", () => {
    expect(productImageEndpoint("https://www.bazardobie.shop")).toBe("https://bazardobie.shop/api/public/product-image");
    expect(productImageEndpoint("http://localhost:8080")).toBe("/api/public/product-image");
  });
});

describe("shared direct and cart product-option selection", () => {
  const base = { productId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", quantity: 1, paymentMethod: "express" };
  for (const mode of ["direct", "cart"]) {
    it(`preserves a normal product through ${mode} checkout`, () => {
      const schema = mode === "direct" ? buyerOrderLineInput.extend({}) : buyerOrderLineInput.array();
      const parsed = schema.parse(mode === "direct" ? base : [base]);
      expect(Array.isArray(parsed) ? parsed[0]?.productId : parsed.productId).toBe(base.productId);
    });
    it(`retains a non-default option through ${mode} checkout`, () => {
      const line = { ...base, variantId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" };
      const schema = mode === "direct" ? buyerOrderLineInput.extend({}) : buyerOrderLineInput.array();
      const parsed = schema.parse(mode === "direct" ? line : [line]);
      expect(Array.isArray(parsed) ? parsed[0]?.variantId : parsed.variantId).toBe(line.variantId);
    });
  }
});