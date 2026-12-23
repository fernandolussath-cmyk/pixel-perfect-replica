import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { View } from "react-native";

import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";

/** A service's illustrative photo, full width, with a quiet stand-in when there is none or it fails to load. */
export function ServicePhoto({ uri, label, height = 192 }: { uri: string | null; label: string; height?: number }) {
  const c = useThemeColors();
  const [failed, setFailed] = useState(false);
  return (
    <View style={{ width: "100%", height, backgroundColor: c.muted, alignItems: "center", justifyContent: "center" }}>
      {uri && !failed ? (
        <Image
          source={{ uri }}
          style={{ width: "100%", height: "100%" }}
          contentFit="cover"
          transition={200}
          onError={() => setFailed(true)}
          accessibilityLabel={label}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <SymbolView {...symbolProps("wrench")} tintColor={c.mutedForeground} size={32} />
      )}
    </View>
  );
}
