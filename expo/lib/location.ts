import { requireOptionalNativeModule } from "expo-modules-core";
import { Platform } from "react-native";

export type Position = { lat: number; lng: number; accuracy: number | null };
export type PositionResult = { ok: true; position: Position } | { ok: false; reason: string };

// A phone shell built before location was added has no module yet: say so instead of crashing at launch.
const available = Platform.OS === "web" || requireOptionalNativeModule("ExpoLocation") != null;

export async function currentPosition(): Promise<PositionResult> {
  if (!available) return { ok: false, reason: "Esta versão do aplicativo ainda não tem acesso à localização. Indique o local de recolha por escrito." };
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Location = require("expo-location") as typeof import("expo-location");
    const permission = await Location.requestForegroundPermissionsAsync();
    if (!permission.granted) {
      return { ok: false, reason: "A localização não foi autorizada. Autorize-a nas definições do telemóvel ou indique o local de recolha por escrito." };
    }
    const found = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return { ok: true, position: { lat: found.coords.latitude, lng: found.coords.longitude, accuracy: found.coords.accuracy ?? null } };
  } catch {
    return { ok: false, reason: "Não foi possível obter a localização. Ligue a localização do telemóvel e tente num local aberto." };
  }
}
