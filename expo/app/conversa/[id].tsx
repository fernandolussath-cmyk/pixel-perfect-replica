import { router, useLocalSearchParams, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { failureMessage } from "@/lib/errors";
import { useSession } from "@/lib/supabase-auth";
import { useThemeColors } from "@/lib/theme";
import { listMessages, sendMessage } from "@/lib/api.gen";

export default function ConversationScreen() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const c = useThemeColors();
  const { session, loading } = useSession();
  const [messages, setMessages] = useState<Awaited<ReturnType<typeof listMessages>>["messages"]>([]);
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState("");
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    if (!session || !id) return;
    try { setMessages((await listMessages({ conversationId: id })).messages); setProblem(""); }
    catch (error) { setProblem(failureMessage(error, "Não foi possível carregar esta conversa.")); }
  }, [session, id]);

  useEffect(() => { if (!loading && !session) router.replace({ pathname: "/entrar", params: { next: "mensagens" } }); }, [session, loading]);

  useFocusEffect(useCallback(() => {
    void load();
    const timer = setInterval(() => void load(), 3500);
    return () => clearInterval(timer);
  }, [load]));

  const submit = async () => {
    const body = draft.trim();
    if (!body || !id || sending) return;
    setSending(true);
    setProblem("");
    try {
      const sent = await sendMessage({ conversationId: id, body });
      setMessages((current) => [...current, sent]);
      setDraft("");
      await load();
    } catch (error) { setProblem(failureMessage(error, "Não foi possível enviar a mensagem.")); }
    finally { setSending(false); }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={Platform.OS === "ios" ? 88 : 0}>
      <View className="border-b border-border px-4 py-3"><Text className="text-[18px] font-bold text-foreground">{name || "Conversa"}</Text><Text className="text-[12px] text-muted-foreground">As mensagens são sincronizadas com o site.</Text></View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, gap: 10 }} keyboardShouldPersistTaps="handled">
        {problem ? <Text className="text-[13px] text-destructive">{problem}</Text> : null}
        {messages.length === 0 ? <Text className="py-8 text-center text-muted-foreground">Ainda não existem mensagens.</Text> : messages.map((message) => (
          <View key={message.id} className={message.mine ? "max-w-[85%] self-end rounded-2xl rounded-br-sm bg-primary px-4 py-3" : "max-w-[85%] self-start rounded-2xl rounded-bl-sm bg-card px-4 py-3"}>
            <Text className={message.mine ? "text-primary-foreground" : "text-foreground"}>{message.body}</Text>
            <Text className={message.mine ? "mt-1 text-right text-[10px] text-primary-foreground/75" : "mt-1 text-right text-[10px] text-muted-foreground"}>{new Date(message.createdAt).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" })}</Text>
          </View>
        ))}
      </ScrollView>
      <View className="flex-row items-end gap-2 border-t border-border bg-background p-3">
        <View className="flex-1"><Input value={draft} onChangeText={setDraft} placeholder="Escreva uma mensagem…" multiline maxLength={2000} /></View>
        <Button onPress={() => void submit()} disabled={sending || !draft.trim()}>{sending ? "…" : "Enviar"}</Button>
      </View>
    </KeyboardAvoidingView>
  );
}
