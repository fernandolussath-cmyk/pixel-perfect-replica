import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { FlatList, Pressable, View } from "react-native";

import { ProductPhoto } from "@/components/shop/ProductPhoto";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { useCart } from "@/lib/cart";
import { cartTotals, type CartLine } from "@/lib/cart-rules";
import { kz } from "@/lib/format";
import { tick } from "@/lib/haptics";
import { READABLE_WIDTH } from "@/lib/layout";
import { useSession } from "@/lib/supabase-auth";
import { symbolProps } from "@/lib/symbols";
import { useTabInsets } from "@/lib/tab-insets";
import { space, useThemeColors } from "@/lib/theme";

function SummaryRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View className="flex-row items-baseline justify-between gap-item">
      <Text className={strong ? "flex-1 text-[17px] font-semibold text-foreground" : "flex-1 text-[15px] text-muted-foreground"}>{label}</Text>
      <Text
        className={strong ? "text-[22px] font-bold text-foreground" : "text-[15px] text-foreground"}
        style={{ fontVariant: ["tabular-nums"] }}
      >
        {value}
      </Text>
    </View>
  );
}

export default function CartScreen() {
  const c = useThemeColors();
  const pad = useTabInsets();
  const cart = useCart();
  const toast = useToast();
  const { session } = useSession();
  const totals = cartTotals(cart.lines);

  const removeLine = (line: CartLine) => {
    const index = cart.lines.findIndex((entry) => entry.key === line.key);
    cart.remove(line.key);
    toast.show({ message: "Removido do carrinho", action: { label: "Anular", onPress: () => cart.restore(line, index) } });
  };

  const stepButton = (line: CartLine, sign: 1 | -1) => {
    const atMinimum = sign < 0 && line.quantity <= line.minimumQuantity;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={sign > 0 ? `Aumentar quantidade de ${line.name}` : `Diminuir quantidade de ${line.name}`}
        disabled={atMinimum}
        onPress={() => {
          tick();
          cart.setQuantity(line.key, line.quantity + sign);
        }}
        className="min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-secondary active:bg-secondary/70"
        style={{ opacity: atMinimum ? 0.4 : 1 }}
      >
        <SymbolView {...symbolProps(sign > 0 ? "plus" : "minus")} tintColor={c.foreground} size={18} />
      </Pressable>
    );
  };

  const header = (
    <Text accessibilityRole="header" className="pb-stack text-[34px] font-bold leading-10 text-foreground">
      Carrinho
    </Text>
  );

  const footer =
    cart.lines.length > 0 ? (
      <View className="gap-item pt-inset">
        <SummaryRow label="Produtos" value={kz(totals.subtotal)} />
        <SummaryRow label="Entrega" value={totals.delivery > 0 ? kz(totals.delivery) : "Sem taxa"} />
        <SummaryRow label="Total" value={kz(totals.total)} strong />
        <Button
          className="mt-stack"
          onPress={() => (session ? router.push("/checkout") : router.push({ pathname: "/entrar", params: { next: "checkout" } }))}
        >
          {session ? "Finalizar encomenda" : "Entrar para encomendar"}
        </Button>
        {!session ? (
          <Text className="text-center text-[13px] text-muted-foreground">Para encomendar é preciso ter conta no Bazar do Bié.</Text>
        ) : null}
      </View>
    ) : undefined;

  const empty = cart.ready ? (
    <View className="items-center gap-item py-pause">
      <SymbolView {...symbolProps("cart")} tintColor={c.mutedForeground} size={40} />
      <Text className="text-center text-[17px] font-semibold text-foreground">O carrinho está vazio</Text>
      <Text className="text-center text-[15px] text-muted-foreground">Os produtos que adicionar aparecem aqui.</Text>
      <Button variant="tinted" onPress={() => router.navigate("/")}>
        Ver produtos
      </Button>
    </View>
  ) : undefined;

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: c.background }}
      data={cart.lines}
      keyExtractor={(line) => line.key}
      contentInsetAdjustmentBehavior="automatic"
      ListHeaderComponent={header}
      ListFooterComponent={footer}
      ListEmptyComponent={empty}
      contentContainerStyle={{
        width: "100%",
        maxWidth: READABLE_WIDTH,
        alignSelf: "center",
        paddingHorizontal: space.inset,
        paddingTop: pad.top + space.inset,
        paddingBottom: pad.bottom + space.group,
        gap: space.inset,
      }}
      renderItem={({ item: line }) => (
        <View className="flex-row gap-item">
          <ProductPhoto uri={line.imageUrl} size={84} radius={12} />
          <View className="flex-1 gap-inline">
            <Text className="text-[15px] leading-5 text-foreground" numberOfLines={2}>
              {line.name}
            </Text>
            {line.variantLabel ? (
              <Text className="text-[13px] text-muted-foreground" numberOfLines={1}>
                {line.variantLabel}
              </Text>
            ) : null}
            <Text className="text-[17px] font-bold text-primary" style={{ fontVariant: ["tabular-nums"] }}>
              {kz(line.unitPrice * line.quantity)}
            </Text>
            <View className="flex-row items-center gap-stack pt-inline">
              {stepButton(line, -1)}
              <Text
                className="min-w-[32px] text-center text-[17px] font-semibold text-foreground"
                style={{ fontVariant: ["tabular-nums"] }}
                accessibilityLabel={`Quantidade ${line.quantity}`}
              >
                {line.quantity}
              </Text>
              {stepButton(line, 1)}
              <View className="flex-1" />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remover ${line.name} do carrinho`}
                onPress={() => removeLine(line)}
                className="min-h-[44px] min-w-[44px] items-center justify-center rounded-full active:bg-secondary"
              >
                <SymbolView {...symbolProps("trash")} tintColor={c.mutedForeground} size={20} />
              </Pressable>
            </View>
          </View>
        </View>
      )}
    />
  );
}
