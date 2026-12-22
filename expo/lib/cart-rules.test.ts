import { describe, expect, test } from "bun:test";

import { cartTotals, clampQuantity, groupBySeller, isDeliveryCovered, type CartLine } from "./cart-rules";

const line = (over: Partial<CartLine>): CartLine => ({
  key: "p:",
  productId: "p",
  variantId: null,
  name: "Produto",
  variantLabel: null,
  imageUrl: null,
  unitPrice: 1000,
  quantity: 1,
  minimumQuantity: 1,
  deliveryFee: 0,
  deliveryScope: "municipality",
  sellerId: "s1",
  sellerName: "Loja",
  sellerMunicipality: "Cuíto",
  sellerProvince: "Bié",
  paymentMethods: ["keche"],
  ...over,
});

describe("cart rules", () => {
  test("total is price times quantity plus one delivery fee per line", () => {
    const totals = cartTotals([line({ unitPrice: 2500, quantity: 3, deliveryFee: 500 }), line({ unitPrice: 1000, quantity: 2, deliveryFee: 300 })]);
    expect(totals).toEqual({ subtotal: 9500, delivery: 800, total: 10300 });
  });

  test("quantity never goes below the listing minimum", () => {
    expect(clampQuantity(1, 5)).toBe(5);
    expect(clampQuantity(8, 5)).toBe(8);
    expect(clampQuantity(Number.NaN, 2)).toBe(2);
  });

  test("delivery covers the seller's municipality, or the province when the listing says so", () => {
    expect(isDeliveryCovered(line({}), "Cuito", "Bie")).toBe(true);
    expect(isDeliveryCovered(line({}), "Andulo", "Bié")).toBe(false);
    expect(isDeliveryCovered(line({ deliveryScope: "province" }), "Andulo", "Bié")).toBe(true);
    expect(isDeliveryCovered(line({ deliveryScope: "province" }), "Huambo", "Huambo")).toBe(false);
    expect(isDeliveryCovered(line({ deliveryScope: "unconfigured" }), "Cuíto", "Bié")).toBe(false);
  });

  test("lines of one seller share one payment choice", () => {
    const groups = groupBySeller([line({ key: "a" }), line({ key: "b", paymentMethods: ["iban"] }), line({ key: "c", sellerId: "s2" })]);
    expect(groups.map((group) => group.lines.length)).toEqual([2, 1]);
    expect(groups[0]?.methods).toEqual(["keche", "iban"]);
  });
});
