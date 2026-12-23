import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { useEffect } from "react";
import { Platform } from "react-native";

import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/lib/supabase-auth";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export function NativePushRegistration() {
  const { session } = useSession();

  useEffect(() => {
    if (Platform.OS === "web" || !session) return;
    let cancelled = false;
    const register = async () => {
      try {
        if (Platform.OS === "android") {
          await Notifications.setNotificationChannelAsync("default", {
            name: "Notificações do Bazar do Bié",
            importance: Notifications.AndroidImportance.MAX,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: "#c63c8a",
          });
        }
        const current = await Notifications.getPermissionsAsync();
        const permission = current.granted ? current : await Notifications.requestPermissionsAsync();
        if (!permission.granted) return;
        const projectId =
          Constants.easConfig?.projectId ??
          Constants.expoConfig?.extra?.eas?.projectId ??
          process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
        const tokenResult = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
        if (cancelled) return;
        const { error } = await supabase.from("expo_push_tokens").upsert(
          { user_id: session.user.id, expo_push_token: tokenResult.data, platform: Platform.OS, enabled: true, updated_at: new Date().toISOString() },
          { onConflict: "expo_push_token" },
        );
        if (error) console.warn("[push] não foi possível registar o dispositivo:", error.message);
      } catch (error) {
        console.warn("[push] registo de notificações nativas indisponível:", error);
      }
    };
    void register();
    const subscription = Notifications.addPushTokenListener(() => void register());
    return () => { cancelled = true; subscription.remove(); };
  }, [session?.user.id]);

  useEffect(() => {
    const response = Notifications.addNotificationResponseReceivedListener((event) => {
      const data = event.notification.request.content.data as { url?: string };
      const url = data?.url ?? "";
      if (url.includes("mototaxi-motorista")) {
        // The app route is native; do not send the web path to the router.
        import("expo-router").then(({ router }) => router.push("/motorista"));
      } else if (url.includes("mensagens")) {
        import("expo-router").then(({ router }) => router.push("/mensagens"));
      }
    });
    return () => response.remove();
  }, []);

  return null;
}
