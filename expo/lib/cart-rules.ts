// Pure cart rules, shared by the cart, the checkout and their tests.

export type CartLine = {
  key: string;
  productId: string;
  variantId: string | null;
  name: string;
  variantLabel: string | null;
  imageUrl: string | null;
  unitPrice: number;
  quantity: number;
  minimumQuantity: number;
  deliveryFee: number;
  deliveryScope: string;
  sellerId: string | null;
  sellerName: string;
  sellerMunicipality: string;
  sellerProvince: string | null;
  paymentMethods: string[];
};

export function lineKey(productId: string, variantId: string | null): string {
  return `${productId}:${variantId ?? ""}`;
}

export function clampQuantity(quantity: number, minimum: number): number {
  const floor = Math.max(1, Math.floor(minimum) || 1);
  if (!Number.isFinite(quantity)) return floor;
  return Math.min(100000, Math.max(floor, Math.floor(quantity)));
}

export function normalizeArea(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

/** The seller delivers inside their own municipality, or the whole province when the listing says so. */
export function isDeliveryCovered(
  line: Pick<CartLine, "deliveryScope" | "sellerMunicipality" | "sellerProvince">,
  municipality: string,
  province: string,
): boolean {
  if (line.deliveryScope === "unconfigured") return false;
  const sellerProvince = normalizeArea(line.sellerProvince);
  const buyerProvince = normalizeArea(province);
  if (!sellerProvince || !buyerProvince || sellerProvince !== buyerProvince) return false;
  if (line.deliveryScope === "province") return true;
  return normalizeArea(line.sellerMunicipality) === normalizeArea(municipality);
}

/** Delivery is charged once per cart line, as the order register stores it. */
export function cartTotals(lines: readonly CartLine[]): { subtotal: number; delivery: number; total: number } {
  const subtotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const delivery = lines.reduce((sum, line) => sum + line.deliveryFee, 0);
  return { subtotal, delivery, total: subtotal + delivery };
}

export type SellerGroup = { sellerId: string; sellerName: string; methods: string[]; lines: CartLine[] };

export function groupBySeller(lines: readonly CartLine[]): SellerGroup[] {
  const groups = new Map<string, SellerGroup>();
  for (const line of lines) {
    const id = line.sellerId ?? `sem-vendedor:${line.productId}`;
    const group = groups.get(id) ?? { sellerId: id, sellerName: line.sellerName, methods: [], lines: [] };
    group.lines.push(line);
    for (const method of line.paymentMethods) if (!group.methods.includes(method)) group.methods.push(method);
    groups.set(id, group);
  }
  return [...groups.values()];
}
