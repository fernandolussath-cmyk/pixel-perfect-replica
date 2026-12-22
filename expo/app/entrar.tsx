import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Field } from "@/components/shop/States";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { READABLE_WIDTH } from "@/lib/layout";
import { getAccessToken, signIn, signUp } from "@/lib/supabase-auth";
import { space, useThemeColors } from "@/lib/theme";

function authMessage(error: unknown, creating: boolean): string {
  const text = error instanceof Error ? error.message.toLowerCase() : "";
  if (text.includes("invalid login")) return "Email ou palavra-passe incorrectos.";
  if (text.includes("not confirmed")) return "Confirme primeiro o email que lhe enviámos.";
  if (text.includes("already registered") || text.includes("already been registered")) return "Já existe uma conta com este email. Entre com a sua palavra-passe.";
  if (text.includes("password")) return "A palavra-passe precisa de pelo menos 6 caracteres.";
  if (text.includes("network") || text.includes("fetch")) return "Sem ligação. Verifique a internet e tente novamente.";
  return creating ? "Não foi possível criar a conta. Tente novamente." : "Não foi possível entrar. Tente novamente.";
}

export default function SignInScreen() {
  const { next } = useLocalSearchParams<{ next?: string }>();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const [creating, setCreating] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [notice, setNotice] = useState("");

  const leave = () => {
    if (next === "checkout") router.replace("/checkout");
    else if (router.canGoBack()) router.back();
    else router.replace("/");
  };

  const submit = async () => {
    const address = email.trim().toLowerCase();
    setProblem("");
    setNotice("");
    if (!/^\S+@\S+\.\S+$/.test(address)) return setProblem("Indique um email válido.");
    if (password.length < 6) return setProblem("A palavra-passe precisa de pelo menos 6 caracteres.");
    setBusy(true);
    try {
      if (creating) {
        await signUp(address, password);
        if (!(await getAccessToken())) {
          setCreating(false);
          setPassword("");
          setNotice("Enviámos um email para confirmar a conta. Depois de confirmar, entre aqui com a sua palavra-passe.");
          return;
        }
      } else {
        await signIn(address, password);
      }
      leave();
    } catch (error) {
      setProblem(authMessage(error, creating));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          width: "100%",
          maxWidth: READABLE_WIDTH,
          alignSelf: "center",
          padding: space.margin,
          paddingBottom: insets.bottom + space.group,
          gap: space.inset,
        }}
      >
        <Text className="text-[17px] leading-6 text-muted-foreground">
          {creating
            ? "Crie a sua conta para encomendar e acompanhar os seus pedidos."
            : "Entre com a mesma conta que usa no site do Bazar do Bié."}
        </Text>
        <Field label="Email">
          <Input
            value={email}
            onChangeText={setEmail}
            placeholder="nome@exemplo.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
          />
        </Field>
        <Field label="Palavra-passe">
          <Input
            value={password}
            onChangeText={setPassword}
            placeholder="Pelo menos 6 caracteres"
            secureTextEntry
            autoCapitalize="none"
            autoComplete={creating ? "new-password" : "current-password"}
            textContentType={creating ? "newPassword" : "password"}
            onSubmitEditing={submit}
            returnKeyType="go"
          />
        </Field>
        {problem ? <Text className="text-[15px] text-destructive">{problem}</Text> : null}
        {notice ? <Text className="text-[15px] leading-5 text-foreground">{notice}</Text> : null}
        <Button onPress={submit} disabled={busy}>
          {busy ? "Um momento…" : creating ? "Criar conta" : "Entrar"}
        </Button>
        <Button
          variant="ghost"
          onPress={() => {
            setCreating((value) => !value);
            setProblem("");
          }}
        >
          {creating ? "Já tenho conta" : "Criar uma conta nova"}
        </Button>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
