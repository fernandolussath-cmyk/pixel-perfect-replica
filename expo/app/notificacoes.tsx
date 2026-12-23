import * as Notifications from "expo-notifications";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Linking, Platform, Pressable, RefreshControl, ScrollView, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { failureMessage } from "@/lib/errors";
import { useSession } from "@/lib/supabase-auth";
import { useThemeColors } from "@/lib/theme";

type Presented = Awaited<ReturnType<typeof Notifications.getPresentedNotificationsAsync>>[number];

function destinationFor(data: Record<string, unknown>): string | null {
  const url = typeof data.url === "string" ? data.url : "";
  if (url.includes("mototaxi-motorista")) return "/motorista";
  if (url.includes("mensagens")) return "/mensagens";
  if (url.includes("mototaxi")) return "/mototaxi";
  return null;
}

export default function NotificationsScreen() {
  const c = useThemeColors();
  const { session, loading } = useSession();
  const [permission, setPermission] = useState<Notifications.NotificationPermissionsStatus | null>(null);
  const [items, setItems] = useState<Presented[]>([]);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setProblem("");
    try {
      const [p, delivered] = await Promise.all([
        Notifications.getPermissionsAsync(),
        Notifications.getPresentedNotificationsAsync(),
      ]);
      setPermission(p);
      setItems(delivered);
    } catch (error) {
      setProblem(failureMessage(error, "Não foi possível consultar as notificações deste dispositivo."));
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void load();
  }, [load]));

  const enable = async () => {
    setBusy(true);
    setProblem("");
    try {
      const current = await Notifications.getPermissionsAsync();
      const next = current.granted ? current : await Notifications.requestPermissionsAsync();
      setPermission(next);
      if (!next.granted) {
        setProblem("A permissão foi recusada. Active as notificações nas definições do telemóvel.");
      } else {
        await load();
      }
    } catch (error) {
      setProblem(failureMessage(error, "Não foi possível pedir autorização para notificações."));
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    setBusy(true);
    try {
      await Notifications.dismissAllNotificationsAsync();
      await load();
    } catch (error) {
      setProblem(failureMessage(error, "Não foi possível limpar as notificações apresentadas."));
    } finally {
      setBusy(false);
    }
  };

  const status = !permission ? "A verificar…" : permission.granted ? "Activadas neste dispositivo" : permission.canAskAgain ? "Ainda não activadas" : "Bloqueadas nas definições";

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={busy} onRefresh={() => void load()} tintColor={c.primary} />}
      contentContainerStyle={{ padding: 16, gap: 14 }}
    >
      <View className="gap-1">
        <Text accessibilityRole="header" className="text-[30px] font-bold text-foreground">Notificações</Text>
        <Text className="text-[14px] text-muted-foreground">Alertas de mensagens, pedidos de viagem e actividade da sua conta.</Text>
      </View>

      <View className="gap-3 rounded-card border border-border bg-card p-inset">
        <Text className="text-[15px] text-muted-foreground">Estado neste dispositivo</Text>
        <Text className="text-[17px] font-semibold text-foreground">{status}</Text>
        {!permission?.granted ? (
          <Button onPress={() => void (permission && !permission.canAskAgain ? Linking.openSettings() : enable())} disabled={busy}>
            {permission && !permission.canAskAgain ? "Abrir definições do telemóvel" : "Activar notificações"}
          </Button>
        ) : (
          <Text className="text-[13px] text-muted-foreground">O sistema operativo pode apresentar estes alertas mesmo quando a aplicação está fechada. A entrega depende da ligação e da configuração do serviço push.</Text>
        )}
        {Platform.OS === "web" ? <Text className="text-[13px] text-muted-foreground">As notificações push nativas estão disponíveis na aplicação Android/iOS.</Text> : null}
      </View>

      {problem ? <Text className="text-[14px] text-destructive">{problem}</Text> : null}

      <View className="flex-row items-center justify-between">
        <View className="flex-1 gap-1">
          <Text className="text-[19px] font-bold text-foreground">Recebidas neste dispositivo</Text>
          <Text className="text-[12px] text-muted-foreground">Alertas que ainda estão apresentados pelo sistema operativo.</Text>
        </View>
        {items.length > 0 ? <Button variant="tinted" disabled={busy} onPress={() => void clear()}>Limpar</Button> : null}
      </View>

      {items.length === 0 ? (
        <View className="gap-2 rounded-card bg-card p-inset">
          <Text className="font-semibold text-foreground">Sem notificações apresentadas</Text>
          <Text className="text-[14px] text-muted-foreground">Quando este dispositivo receber um alerta, ele aparecerá aqui enquanto permanecer no centro de notificações do sistema.</Text>
          <Button variant="tinted" onPress={() => void load()}>Actualizar</Button>
        </View>
      ) : items.map((item) => {
        const content = item.request.content;
        const data = (content.data ?? {}) as Record<string, unknown>;
        const destination = destinationFor(data);
        return (
          <Pressable
            key={item.request.identifier}
            accessibilityRole={destination ? "button" : "text"}
            disabled={!destination}
            onPress={() => { if (destination) router.push(destination as never); }}
            className="gap-2 rounded-card border border-border bg-card p-inset"
          >
            <View className="flex-row items-start justify-between gap-2">
              <Text className="flex-1 text-[15px] font-semibold text-foreground">{content.title || "Bazar do Bié"}</Text>
              <Text className="text-[11px] text-muted-foreground">{new Date(item.date).toLocaleString("pt-AO", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</Text>
            </View>
            {content.body ? <Text className="text-[14px] text-muted-foreground">{content.body}</Text> : null}
            {destination ? <Text className="text-[12px] font-semibold text-primary">Abrir no aplicativo</Text> : null}
          </Pressable>
        );
      })}

      {!session && !loading ? <Text className="text-[13px] text-muted-foreground">Entre na sua conta para receber alertas associados ao seu perfil.</Text> : null}
    </ScrollView>
  );
}
