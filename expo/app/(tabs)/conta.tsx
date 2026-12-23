import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { deleteMyAccount } from "@/lib/api.gen";
import { failureMessage } from "@/lib/errors";
import { READABLE_WIDTH } from "@/lib/layout";
import { signOut, useSession } from "@/lib/supabase-auth";
import { symbolProps } from "@/lib/symbols";
import { useTabInsets } from "@/lib/tab-insets";
import { hairline, space, useThemeColors } from "@/lib/theme";

type RowProps = { icon: Parameters<typeof symbolProps>[0]; label: string; detail?: string; onPress: () => void; last?: boolean };

function Row({ icon, label, detail, onPress, last }: RowProps) {
  const c = useThemeColors();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="min-h-[52px] flex-row items-center gap-item px-inset active:bg-secondary">
      <SymbolView {...symbolProps(icon)} tintColor={c.primary} size={22} />
      <View
        className="min-h-[52px] flex-1 flex-row items-center gap-item py-stack"
        style={last ? undefined : { borderBottomWidth: hairline, borderBottomColor: c.border }}
      >
        <View className="flex-1">
          <Text className="text-[17px] text-foreground">{label}</Text>
          {detail ? <Text className="text-[13px] text-muted-foreground">{detail}</Text> : null}
        </View>
        <SymbolView {...symbolProps("chevron.right")} tintColor={c.mutedForeground} size={14} />
      </View>
    </Pressable>
  );
}

function Group({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <View className="gap-stack">
      {title ? <Text className="px-inset text-[13px] font-semibold text-muted-foreground">{title}</Text> : null}
      <View className="overflow-hidden rounded-card bg-card">{children}</View>
    </View>
  );
}

export default function AccountScreen() {
  const c = useThemeColors();
  const pad = useTabInsets();
  const toast = useToast();
  const { session, loading } = useSession();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [problem, setProblem] = useState("");

  const removeAccount = async () => {
    setDeleting(true);
    setProblem("");
    try {
      const { outcome } = await deleteMyAccount();
      setConfirmingDelete(false);
      if (outcome === "deleted") {
        await signOut();
        toast.show({ message: "Conta eliminada" });
      } else {
        toast.show({ message: "Pedido de eliminação enviado à administração", duration: 6000 });
      }
    } catch (error) {
      setProblem(failureMessage(error, "Não foi possível eliminar a conta. Tente novamente."));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{
        width: "100%",
        maxWidth: READABLE_WIDTH,
        alignSelf: "center",
        paddingHorizontal: space.inset,
        paddingTop: pad.top + space.inset,
        paddingBottom: pad.bottom + space.group,
        gap: space.group,
      }}
    >
      <View className="gap-inline">
        <Text accessibilityRole="header" className="text-[34px] font-bold leading-10 text-foreground">
          Conta
        </Text>
        {session ? (
          <Text className="text-[15px] text-muted-foreground" numberOfLines={1}>
            {session.user.email}
          </Text>
        ) : null}
      </View>

      {!session && !loading ? (
        <View className="gap-item">
          <Text className="text-[17px] leading-6 text-foreground">Entre para encomendar, pedir serviços e acompanhar os seus pedidos.</Text>
          <Button onPress={() => router.push("/entrar")}>Entrar ou criar conta</Button>
        </View>
      ) : null}

      <Group>
        <Row icon="shippingbox" label="Os meus pedidos" detail="Encomendas e pedidos de serviço" onPress={() => router.push("/pedidos")} last />
      </Group>

      <Group title="Serviços">
        <Row icon="bicycle" label="Bazar Seguro" detail="Pedir uma viagem de mototáxi" onPress={() => router.navigate("/mototaxi")} />
        <Row icon="person" label="Painel do Passageiro" detail="Cadastro para pedir viagens" onPress={() => router.push("/passageiro")} />
        {session ? <Row icon="bicycle" label="Painel do Motorista" detail="Pedidos, viagens, mensagens e pagamentos" onPress={() => router.push("/motorista")} /> : null}
        {session ? <Row icon="message" label="Mensagens" detail="Conversas e mensagens recebidas" onPress={() => router.push("/mensagens")} /> : null}
        <Row icon="bell" label="Notificações" detail="Alertas e permissões deste dispositivo" onPress={() => router.push("/notificacoes")} />
        <Row icon="shield" label="Cartões Seguro" onPress={() => router.push("/cartoes")} />
        <Row icon="fork.knife" label="Alimentação" onPress={() => router.push("/alimentacao")} />
        <Row icon="shippingbox" label="Bazar do Bié Express" onPress={() => router.push("/express")} />
        <Row icon="magnifyingglass" label="Acompanhar encomenda" onPress={() => router.push("/acompanhar")} last />
      </Group>

      <Group>
        <Row icon="lock" label="Política de privacidade" onPress={() => router.push("/privacidade")} last />
      </Group>

      {session ? (
        <View className="gap-item">
          <Button variant="tinted" onPress={() => void signOut()}>
            Terminar sessão
          </Button>
          {confirmingDelete ? (
            <View className="gap-item rounded-card bg-card p-inset">
              <Text className="text-[17px] font-semibold text-foreground">Eliminar a conta?</Text>
              <Text className="text-[15px] leading-5 text-muted-foreground">
                A conta e o acesso aos seus pedidos deixam de existir e não podem ser recuperados. Contas com loja ou perfil de motorista são encerradas pela
                administração, por causa dos registos de vendas.
              </Text>
              {problem ? <Text className="text-[15px] text-destructive">{problem}</Text> : null}
              <Pressable
                accessibilityRole="button"
                disabled={deleting}
                onPress={removeAccount}
                className="min-h-[44px] items-center justify-center rounded-control bg-destructive px-4 active:opacity-80"
              >
                <Text className="font-semibold text-destructive-foreground">{deleting ? "A eliminar…" : "Eliminar definitivamente"}</Text>
              </Pressable>
              <Button variant="ghost" onPress={() => setConfirmingDelete(false)}>
                Cancelar
              </Button>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => setConfirmingDelete(true)}
              className="min-h-[44px] items-center justify-center rounded-control active:bg-secondary"
            >
              <Text className="text-destructive">Eliminar conta</Text>
            </Pressable>
          )}
        </View>
      ) : null}
    </ScrollView>
  );
}
