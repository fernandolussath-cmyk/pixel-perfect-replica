import { View } from "react-native";

import { Text } from "@/components/ui/Text";
import { ZoomLink } from "@/components/ui/ZoomLink";
import type { ListProductsOutput } from "@/lib/api.gen";
import { kz } from "@/lib/format";

import { ProductPhoto } from "./ProductPhoto";

export type ProductSummary = ListProductsOutput["products"][number];

export function ProductCard({ product, width }: { product: ProductSummary; width: number }) {
  const discounted = product.originalPrice !== null && product.originalPrice > product.price;
  return (
    <ZoomLink
      href={{ pathname: "/produto/[id]", params: { id: product.id } }}
      style={{ width }}
      accessibilityLabel={`${product.name}, ${kz(product.price)}, ${product.municipality}`}
    >
      <ProductPhoto uri={product.imageUrl} size={width} />
      <View className="gap-inline px-inline pt-stack">
        <Text className="text-[17px] font-bold text-primary" style={{ fontVariant: ["tabular-nums"] }}>
          {kz(product.price)}
        </Text>
        {discounted ? (
          <Text className="text-[13px] text-muted-foreground" style={{ textDecorationLine: "line-through" }}>
            {kz(product.originalPrice ?? 0)}
          </Text>
        ) : null}
        <Text className="text-[15px] leading-5 text-foreground" numberOfLines={2}>
          {product.name}
        </Text>
        <Text className="text-[13px] text-muted-foreground" numberOfLines={1}>
          {product.municipality}
        </Text>
      </View>
    </ZoomLink>
  );
}
