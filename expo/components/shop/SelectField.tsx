import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { FlatList, Modal, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/Text";
import { tick } from "@/lib/haptics";
import { symbolProps } from "@/lib/symbols";
import { hairline, useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

export type SelectOption = { value: string; label: string };

/** One choice from a list, opened as a sheet: the app's counterpart of the website's drop-down fields. */
export function SelectField({
  label,
  value,
  options,
  onChange,
  placeholder,
  disabled,
  className,
}: {
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  placeholder: string;
  disabled?: boolean;
  className?: string;
}) {
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const current = options.find((option) => option.value === value);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? placeholder}`}
        accessibilityState={{ disabled: Boolean(disabled) }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        className={cn("min-h-[44px] flex-row items-center gap-stack rounded-control bg-input px-4 active:opacity-80", className)}
        style={{ opacity: disabled ? 0.5 : 1 }}
      >
        <Text className={cn("flex-1 text-[15px]", current ? "text-foreground" : "text-muted-foreground")} numberOfLines={1}>
          {current?.label ?? placeholder}
        </Text>
        <SymbolView {...symbolProps("chevron.down")} tintColor={c.mutedForeground} size={16} />
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="Fechar" className="flex-1 bg-black/40" onPress={() => setOpen(false)} />
        <View className="max-h-[70%] rounded-t-[20px] bg-card" style={{ paddingBottom: insets.bottom }}>
          <View className="flex-row items-center px-inset py-item" style={{ borderBottomWidth: hairline, borderBottomColor: c.border }}>
            <Text accessibilityRole="header" className="flex-1 text-[17px] font-semibold text-foreground">
              {label}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setOpen(false)}
              className="min-h-[44px] min-w-[44px] items-center justify-center rounded-full active:bg-secondary"
            >
              <Text className="text-[17px] text-primary">Fechar</Text>
            </Pressable>
          </View>
          <FlatList
            data={options}
            keyExtractor={(option) => option.value || "__none__"}
            renderItem={({ item }) => (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: item.value === value }}
                onPress={() => {
                  tick();
                  onChange(item.value);
                  setOpen(false);
                }}
                className="min-h-[48px] flex-row items-center gap-item px-inset active:bg-secondary"
              >
                <Text className={cn("flex-1 text-[17px]", item.value === value ? "font-semibold text-primary" : "text-foreground")}>{item.label}</Text>
                {item.value === value ? <SymbolView {...symbolProps("checkmark")} tintColor={c.primary} size={18} /> : null}
              </Pressable>
            )}
          />
        </View>
      </Modal>
    </>
  );
}
