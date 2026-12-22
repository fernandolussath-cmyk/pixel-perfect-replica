import AsyncStorage from "@react-native-async-storage/async-storage";
import { colorScheme } from "nativewind";

// The same choice the website keeps: a light or dark theme the person picked, else the phone's own.
const KEY = "bazar-do-bie-theme";

export function setDarkTheme(dark: boolean) {
  colorScheme.set(dark ? "dark" : "light");
  AsyncStorage.setItem(KEY, dark ? "dark" : "light").catch(() => undefined);
}

export function restoreTheme() {
  AsyncStorage.getItem(KEY)
    .then((saved) => {
      if (saved === "dark" || saved === "light") colorScheme.set(saved);
    })
    .catch(() => undefined);
}
