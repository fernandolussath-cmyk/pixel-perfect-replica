import { z } from "zod";

export const productOptionSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1, "Indica o nome da opção.").max(80),
  price: z.number().finite().min(0).max(1_000_000_000).multipleOf(0.01),
});
export const productOptionsSchema = z.array(productOptionSchema).max(10, "Podes adicionar no máximo 10 opções.")
  .refine((options) => new Set(options.map((option) => option.id)).size === options.length, "As opções devem ser distintas.");
export type ProductOption = z.infer<typeof productOptionSchema>;
export function readProductOptions(value: unknown): ProductOption[] {
  const result = productOptionsSchema.safeParse(value);
  return result.success ? result.data : [];
}
export function selectedProductPrice(product: { price: number; variants?: unknown }, variantId?: string | null): number {
  const options = readProductOptions(product.variants);
  if (!options.length) {
    if (variantId) throw new Error("Esta opção já não está disponível.");
    return Number(product.price);
  }
  const option = options.find((entry) => entry.id === variantId);
  if (!option) throw new Error("Escolhe uma opção válida para este produto.");
  return option.price;
}
export function cartLineKey(item: { productId: string; variantId?: string | null }): string {
  return item.variantId ? `${item.productId}:${item.variantId}` : item.productId;
}