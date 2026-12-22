import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { READABLE_WIDTH } from "@/lib/layout";
import { space, useThemeColors } from "@/lib/theme";

/** A pushed screen that scrolls and holds fields: the keyboard and the bottom edge are already handled. */
export function FormScreen({ children, refreshControl }: { children: React.ReactNode; refreshControl?: React.ReactElement }) {
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        {...(refreshControl ? { refreshControl } : {})}
        contentContainerStyle={{
          width: "100%",
          maxWidth: READABLE_WIDTH,
          alignSelf: "center",
          paddingHorizontal: space.inset,
          paddingTop: space.inset,
          paddingBottom: insets.bottom + space.group,
          gap: space.group,
        }}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
