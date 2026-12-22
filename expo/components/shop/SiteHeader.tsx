import { Image } from "expo-image";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Pressable, View } from "react-native";

import { Text } from "@/components/ui/Text";
import { setDarkTheme } from "@/lib/appearance";
import { useCart } from "@/lib/cart";
import { symbolProps } from "@/lib/symbols";
import { useAppColorScheme, useThemeColors } from "@/lib/theme";

function HeaderButton({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="min-h-[44px] min-w-[44px] items-center justify-center rounded-[12px] bg-card active:opacity-80"
    >
      {children}
    </Pressable>
  );
}

/** The website's top band: the official logo, then cart, theme and menu. */
export function SiteHeader() {
  const c = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const { count } = useCart();
  return (
    <View className="flex-row items-center gap-stack rounded-[16px] bg-rose-100 px-[10px] py-stack dark:bg-rose-950">
      <View className="rounded-[10px] bg-white p-inline">
        <Image source={require("../../assets/logo.png")} style={{ width: 56, height: 40 }} contentFit="contain" accessibilityLabel="Bazar do Bié" />
      </View>
      <View className="flex-1" />
      <HeaderButton label={count ? `Carrinho, ${count} artigos` : "Carrinho"} onPress={() => router.push("/carrinho")}>
        <SymbolView {...symbolProps("cart")} tintColor={c.foreground} size={20} />
        {count > 0 ? (
          <View className="absolute -right-[4px] -top-[4px] min-w-[20px] items-center rounded-full bg-orange-500 px-[4px]">
            <Text className="text-[11px] font-bold text-white">{count > 99 ? "99+" : String(count)}</Text>
          </View>
        ) : null}
      </HeaderButton>
      <HeaderButton label={dark ? "Activar tema claro" : "Activar tema escuro"} onPress={() => setDarkTheme(!dark)}>
        <SymbolView {...symbolProps(dark ? "sun.max" : "moon")} tintColor={c.foreground} size={20} />
      </HeaderButton>
      <HeaderButton label="Abrir menu" onPress={() => router.push("/menu")}>
        <SymbolView {...symbolProps("line.3.horizontal", { android: "menu" })} tintColor={c.foreground} size={20} />
      </HeaderButton>
    </View>
  );
}
