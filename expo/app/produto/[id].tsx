import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Stepper } from "@/components/native";
import { Chip } from "@/components/shop/Chip";
import { ProductPhoto } from "@/components/shop/ProductPhoto";
import { LoadFailed } from "@/components/shop/States";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { ZoomTarget } from "@/components/ui/ZoomLink";
import { getProduct } from "@/lib/api.gen";
import { useCart } from "@/lib/cart";
import { lineKey } from "@/lib/cart-rules";
import { kz } from "@/lib/format";
import { success } from "@/lib/haptics";
import { conditionLabel, paymentLabel } from "@/lib/labels";
import { READABLE_WIDTH } from "@/lib/layout";
import { space, useThemeColors } from "@/lib/theme";
import { useAsync } from "@/lib/use-async";

export default function ProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const heroWidth = Math.min(width, READABLE_WIDTH);
  const cart = useCart();
  const toast = useToast();

  const { data, failed, loading, reload } = useAsync(() => getProduct({ id: String(id) }), [id]);
  const product = data?.product ?? null;

  const [variantId, setVariantId] = useState<string | null>(null);
  const [quantity, setQuantity] = useState<number | null>(null);

  const variant = product?.variants.find((entry) => entry.id === variantId) ?? product?.variants[0] ?? null;
  const minimum = product?.minimumQuantity ?? 1;
  const amount = Math.max(minimum, quantity ?? minimum);
  const price = variant?.price ?? product?.price ?? 0;
  const photos = product
    ? [...(variant?.imageUrl ? [variant.imageUrl] : []), ...product.images.map((image) => image.url).filter(Boolean)]
    : [];
  // An older backend answer has no payment methods yet.
  const paymentMethods = product?.paymentMethods ?? [];
  const discounted = !variant && product?.originalPrice != null && product.originalPrice > price;

  const addToCart = () => {
    if (!product) return;
    cart.add({
      key: lineKey(product.id, variant?.id ?? null),
      productId: product.id,
      variantId: variant?.id ?? null,
      name: product.name,
      variantLabel: variant?.label ?? null,
      imageUrl: photos[0] ?? null,
      unitPrice: price,
      quantity: amount,
      minimumQuantity: minimum,
      deliveryFee: product.deliveryFee,
      deliveryScope: product.deliveryScope,
      sellerId: product.sellerId ?? null,
      sellerName: product.sellerName,
      sellerMunicipality: product.municipality,
      sellerProvince: product.province,
      paymentMethods,
    });
    success();
    toast.show({
      message: "Adicionado ao carrinho",
      symbol: "cart",
      action: { label: "Ver carrinho", onPress: () => router.navigate("/carrinho") },
    });
  };

  const deliveryArea =
    product?.deliveryScope === "province"
      ? `Entrega em toda a província${product.province ? ` (${product.province})` : ""}`
      : product?.deliveryScope === "unconfigured"
        ? "Entrega a combinar com o vendedor"
        : `Entrega em ${product?.municipality ?? ""}`;

  return (
    <View style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView contentContainerStyle={{ paddingBottom: space.group }}>
        <ZoomTarget style={{ width: "100%", alignItems: "center", backgroundColor: c.muted }}>
          {photos.length > 1 ? (
            <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ width: heroWidth }}>
              {photos.map((uri, index) => (
                <ProductPhoto key={`${uri}-${index}`} uri={uri} size={heroWidth} radius={0} />
              ))}
            </ScrollView>
          ) : (
            <ProductPhoto uri={photos[0] ?? null} size={heroWidth} radius={0} />
          )}
        </ZoomTarget>

        <View style={{ width: "100%", maxWidth: READABLE_WIDTH, alignSelf: "center" }} className="gap-inset px-inset pt-inset">
          {loading && !product ? (
            <View className="gap-item" accessibilityLabel="A carregar o produto">
              <View className="h-[28px] w-1/2 rounded-full bg-muted" />
              <View className="h-[18px] w-3/4 rounded-full bg-muted" />
              <View className="h-[14px] w-full rounded-full bg-muted" />
              <View className="h-[14px] w-2/3 rounded-full bg-muted" />
            </View>
          ) : failed && !product ? (
            <LoadFailed message="Não foi possível abrir este produto." onRetry={reload} />
          ) : !product ? (
            <View className="items-center gap-item py-pause">
              <Text className="text-center text-[17px] text-foreground">Este produto já não está disponível.</Text>
              <Button variant="tinted" onPress={() => router.back()}>
                Voltar à loja
              </Button>
            </View>
          ) : (
            <>
              <View className="gap-inline">
                <View className="flex-row flex-wrap items-baseline gap-stack">
                  <Text className="text-[28px] font-bold leading-9 text-primary" style={{ fontVariant: ["tabular-nums"] }}>
                    {kz(price)}
                  </Text>
                  {discounted ? (
                    <Text className="text-[15px] text-muted-foreground" style={{ textDecorationLine: "line-through" }}>
                      {kz(product.originalPrice ?? 0)}
                    </Text>
                  ) : null}
                </View>
                <Text className="text-[22px] font-semibold leading-7 text-foreground">{product.name}</Text>
                <Text className="text-[15px] text-muted-foreground">
                  {conditionLabel(product.condition)} · {product.sellerName}
                </Text>
              </View>

              {product.variants.length > 0 ? (
                <View className="gap-stack">
                  <Text className="text-[15px] font-semibold text-foreground">Opção</Text>
                  <View className="flex-row flex-wrap gap-stack">
                    {product.variants.map((entry) => (
                      <Chip key={entry.id} label={entry.label} selected={entry.id === variant?.id} onPress={() => setVariantId(entry.id)} />
                    ))}
                  </View>
                </View>
              ) : null}

              <Stepper
                label="Quantidade"
                detail={minimum > 1 ? `Mínimo de ${minimum} unidades` : undefined}
                value={amount}
                min={minimum}
                max={999}
                onChange={setQuantity}
              />

              <View className="gap-inline">
                <Text className="text-[15px] font-semibold text-foreground">Entrega e pagamento</Text>
                <Text className="text-[15px] leading-5 text-muted-foreground">
                  {deliveryArea}. {product.deliveryFee > 0 ? `Taxa de entrega: ${kz(product.deliveryFee)}.` : "Sem taxa de entrega."}
                </Text>
                {paymentMethods.length > 0 ? (
                  <Text className="text-[15px] leading-5 text-muted-foreground">
                    Aceita: {paymentMethods.map((method) => paymentLabel[method] ?? method).join(", ")}.
                  </Text>
                ) : null}
              </View>

              {product.description ? (
                <View className="gap-inline">
                  <Text className="text-[15px] font-semibold text-foreground">Descrição</Text>
                  <Text className="text-[17px] leading-6 text-foreground">{product.description}</Text>
                </View>
              ) : null}
            </>
          )}
        </View>
      </ScrollView>

      {product ? (
        <View
          className="bg-background px-inset pt-item"
          style={{ paddingBottom: insets.bottom + space.item, width: "100%", maxWidth: READABLE_WIDTH, alignSelf: "center" }}
        >
          <Button onPress={addToCart} accessibilityLabel={`Adicionar ao carrinho, ${kz(price * amount)}`}>
            {`Adicionar ao carrinho · ${kz(price * amount)}`}
          </Button>
        </View>
      ) : null}
    </View>
  );
}
