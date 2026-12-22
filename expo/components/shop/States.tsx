import { View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";

/** A failed load: what failed, in plain words, and a way to try again. */
export function LoadFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View className="items-center gap-item px-margin py-pause">
      <Text className="text-center text-[17px] text-foreground">{message}</Text>
      <Button variant="tinted" onPress={onRetry}>
        Tentar novamente
      </Button>
    </View>
  );
}

/** Rows in the shape of the list that is on its way. */
export function RowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <View className="gap-item" accessibilityLabel="A carregar">
      {Array.from({ length: rows }, (_, index) => (
        <View key={index} className="flex-row gap-item">
          <View className="h-[64px] w-[64px] rounded-control bg-muted" />
          <View className="flex-1 justify-center gap-stack">
            <View className="h-[14px] w-3/4 rounded-full bg-muted" />
            <View className="h-[12px] w-1/2 rounded-full bg-muted" />
          </View>
        </View>
      ))}
    </View>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <View className="gap-stack">
      <Text className="text-[15px] font-semibold text-foreground">{label}</Text>
      {children}
      {hint ? <Text className="text-[13px] text-muted-foreground">{hint}</Text> : null}
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  return (
    <Text accessibilityRole="header" className="text-[22px] font-bold text-foreground">
      {children}
    </Text>
  );
}
