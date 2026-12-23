import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { failureMessage } from "@/lib/errors";
import { shortDate } from "@/lib/format";
import { useSession } from "@/lib/supabase-auth";
import { useThemeColors } from "@/lib/theme";
import { listConversations } from "@/lib/api.gen";

export default function MessagesInboxScreen() {
  const c = useThemeColors();
  const { session, loading } = useSession();
  const [items, setItems] = useState<Awaited<ReturnType<typeof listConversations>>["conversations"]>([]);
  const [problem, setProblem] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!session) return;
    try { setItems((await listConversations()).conversations); setProblem(""); }
    catch (error) { setProblem(failureMessage(error, "Não foi possível carregar as mensagens.")); }
  }, [session]);

  useEffect(() => { if (!loading && !session) router.replace({ pathname: "/entrar", params: { next: "mensagens" } }); }, [session, loading]);

  useFocusEffect(useCallback(() => {
    void load();
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [load]));

  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.background }} contentInsetAdjustmentBehavior="automatic" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.primary} />} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <Text accessibilityRole="header" className="text-[30px] font-bold text-foreground">Mensagens</Text>
      <Text className="text-[14px] text-muted-foreground">Conversas com vendedores, passageiros e motoristas.</Text>
      {problem ? <Text className="text-[14px] text-destructive">{problem}</Text> : null}
      {items.length === 0 ? (
        <View className="gap-item rounded-card bg-card p-inset">
          <Text className="font-semibold text-foreground">Ainda não existem conversas</Text>
          <Text className="text-[14px] text-muted-foreground">Quando receber ou iniciar uma conversa, ela aparecerá aqui.</Text>
          <Button variant="tinted" onPress={() => void load()}>Actualizar</Button>
        </View>
      ) : items.map((item) => (
        <Pressable key={item.id} accessibilityRole="button" onPress={() => router.push({ pathname: "/conversa/[id]", params: { id: item.id, name: item.otherName } })} className="flex-row items-center gap-3 rounded-card bg-card p-inset active:opacity-80">
          <View className="h-11 w-11 items-center justify-center rounded-full bg-primary/15"><Text className="font-bold text-primary">{item.otherName.slice(0, 1).toUpperCase()}</Text></View>
          <View className="flex-1 gap-1">
            <View className="flex-row items-center justify-between gap-2"><Text className="font-semibold text-foreground">{item.otherName}</Text><Text className="text-[11px] text-muted-foreground">{shortDate(item.lastMessageAt)}</Text></View>
            <Text numberOfLines={1} className="text-[13px] text-muted-foreground">{item.lastMessageMine ? "O senhor: " : ""}{item.lastMessage || "Conversa iniciada"}</Text>
          </View>
          {item.unread > 0 ? <View className="min-w-6 items-center rounded-full bg-primary px-2 py-1"><Text className="text-[11px] font-bold text-primary-foreground">{item.unread}</Text></View> : null}
        </Pressable>
      ))}
    </ScrollView>
  );
}
