import { describe, expect, it } from "bun:test";
import { cartLineKey, productOptionsSchema, selectedProductPrice } from "../src/lib/product-options";

const option = (index: number, price = 150000) => ({ id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`, name: `${index} GB`, price });
describe("Product options", () => {
  it("allows up to 10 options but rejects 11", () => {
    expect(productOptionsSchema.safeParse(Array.from({ length: 10 }, (_, i) => option(i))).success).toBe(true);
    expect(productOptionsSchema.safeParse(Array.from({ length: 11 }, (_, i) => option(i))).success).toBe(false);
  });
  it("selects each option's own price", () => {
    const variants = [option(64, 150000), option(128, 180000)];
    expect(selectedProductPrice({ price: 150000, variants }, option(128).id)).toBe(180000);
    expect(selectedProductPrice({ price: 150000, variants }, option(64).id)).toBe(150000);
  });
  it("requires a valid selection and never falls back to a cheaper base price", () => {
    const product = { price: 1, variants: [option(128)] };
    expect(() => selectedProductPrice(product)).toThrow();
    expect(() => selectedProductPrice(product, option(64).id)).toThrow();
  });
  it("preserves products without options", () => {
    expect(selectedProductPrice({ price: 5000, variants: [] })).toBe(5000);
  });
  it("separates options of the same product in the cart", () => {
    expect(cartLineKey({ productId: "phone", variantId: option(64).id })).not.toBe(cartLineKey({ productId: "phone", variantId: option(128).id }));
    expect(cartLineKey({ productId: "phone" })).toBe("phone");
  });
  it("rejects invalid and duplicate options", () => {
    expect(productOptionsSchema.safeParse([option(64), option(64)]).success).toBe(false);
    expect(productOptionsSchema.safeParse([option(64, -1)]).success).toBe(false);
    expect(productOptionsSchema.safeParse([{ ...option(64), name: " " }]).success).toBe(false);
  });
});