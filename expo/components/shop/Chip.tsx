import { Pressable } from "react-native";

import { Text } from "@/components/ui/Text";
import { tick } from "@/lib/haptics";
import { cn } from "@/lib/utils";

/** A choice in a short set: the selected one is the strongest of its kind on the screen. */
export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={() => {
        tick();
        onPress();
      }}
      className={cn(
        "min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-4",
        selected ? "bg-primary active:bg-primary/90" : "bg-secondary active:bg-secondary/70",
      )}
    >
      <Text className={cn("text-[15px]", selected ? "font-semibold text-primary-foreground" : "text-foreground")}>{label}</Text>
    </Pressable>
  );
}
