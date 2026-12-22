import { DarkTheme, DefaultTheme, type Theme } from "expo-router";
import { colorScheme, useColorScheme } from "nativewind";
import { type ColorValue, DynamicColorIOS, Platform, StyleSheet } from "react-native";

export { innerRadius, radius } from "./radius";

// Spacing steps in pt; the same names as the Tailwind spacing tokens.
export const space = { inline: 4, stack: 8, item: 12, inset: 16, margin: 20, group: 32, pause: 48, hero: 96 } as const;

// One device pixel: the width of every separator line (`border-hairline`, `h-hairline` in classes).
export const hairline = StyleSheet.hairlineWidth;

// Hex mirror of the RGB channels in global.css — change a token in both places.
export const palette = {
  light: {
    background: "#faf5f7",
    foreground: "#291a21",
    card: "#ffffff",
    cardForeground: "#291a21",
    primary: "#c63c8a",
    primaryForeground: "#ffffff",
    secondary: "#f3e6ec",
    secondaryForeground: "#291a21",
    muted: "#f3e6ec",
    mutedForeground: "#6c5b62",
    destructive: "#d0181c",
    destructiveForeground: "#ffffff",
    border: "#ecd8e0",
    input: "#f1e4ea",
  },
  dark: {
    background: "#1c0f15",
    foreground: "#f5ebef",
    card: "#27171f",
    cardForeground: "#f5ebef",
    primary: "#f38abe",
    primaryForeground: "#1a0d13",
    secondary: "#35262d",
    secondaryForeground: "#f5ebef",
    muted: "#35262d",
    mutedForeground: "#b2a3a9",
    destructive: "#ed5350",
    destructiveForeground: "#1a0d13",
    border: "#42333a",
    input: "#35262d",
  },
} as const;

export type ColorScheme = keyof typeof palette;
export type ThemeColors = (typeof palette)[ColorScheme];

// NativeWind's store is what `dark:` utilities read, so hook colors and utilities cannot disagree.
export function useAppColorScheme(): ColorScheme {
  return useColorScheme().colorScheme === "dark" ? "dark" : "light";
}

export function useThemeColors(): ThemeColors {
  return palette[useAppColorScheme()];
}

/**
 * A color with a light and a dark value, for style props on every platform (`DynamicColorIOS` throws on Android).
 *
 * iOS swaps it natively when the appearance changes. Android and web return the value for the scheme at the time
 * of the call, so call it while rendering a component that re-renders on a scheme change (one using `useThemeColors`).
 */
export function dynamicColor(light: string, dark: string): ColorValue {
  if (Platform.OS === "ios") return DynamicColorIOS({ light, dark });
  return colorScheme.get() === "dark" ? dark : light;
}

function navigationTheme(scheme: ColorScheme, base: Theme): Theme {
  const colors = palette[scheme];
  return {
    ...base,
    colors: {
      primary: colors.primary,
      background: colors.background,
      card: colors.card,
      text: colors.foreground,
      border: colors.border,
      notification: colors.destructive,
    },
  };
}

export const navigationThemes: Record<ColorScheme, Theme> = {
  light: navigationTheme("light", DefaultTheme),
  dark: navigationTheme("dark", DarkTheme),
};
