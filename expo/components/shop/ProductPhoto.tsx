import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { View, type DimensionValue } from "react-native";

import { symbolProps } from "@/lib/symbols";
import { hairline, useAppColorScheme, useThemeColors } from "@/lib/theme";

/** A product's own photograph at a square, with a quiet stand-in when the listing has none or it fails to load. */
export function ProductPhoto({ uri, size, radius = 16 }: { uri: string | null; size: DimensionValue; radius?: number }) {
  const c = useThemeColors();
  const dark = useAppColorScheme() === "dark";
  const [failed, setFailed] = useState(false);
  const edge = dark ? "rgba(255,255,255,0.10)" : "rgba(41,26,33,0.10)";
  return (
    <View
      style={{
        width: size,
        aspectRatio: 1,
        borderRadius: radius,
        overflow: "hidden",
        backgroundColor: c.muted,
        borderWidth: hairline,
        borderColor: edge,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {uri && !failed ? (
        <Image
          source={{ uri }}
          style={{ width: "100%", height: "100%" }}
          contentFit="cover"
          transition={200}
          onError={() => setFailed(true)}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <SymbolView {...symbolProps("photo")} tintColor={c.mutedForeground} size={28} />
      )}
    </View>
  );
}
