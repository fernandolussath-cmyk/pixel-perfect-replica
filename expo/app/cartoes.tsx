import QRCode from "react-native-qrcode-svg";
import { useCallback, useMemo } from "react";
import { Alert, Linking, RefreshControl, ScrollView, Share, View } from "react-native";

import { FormScreen } from "@/components/shop/FormScreen";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { listMySafetyCards } from "@/lib/api.gen";
import { useSession } from "@/lib/supabase-auth";
import { useThemeColors } from "@/lib/theme";
import { useAsync } from "@/lib/use-async";

const WHATSAPP = "https://wa.me/244931243054?text=Ol%C3%A1%2C%20pretendo%20solicitar%20a%20emiss%C3%A3o%20de%20um%20Cart%C3%A3o%20Bazar%20Seguro.%20Gostaria%20de%20saber%20como%20proceder.";

const stateLabel: Record<string, string> = {
  ACTIVO: "Activo",
  EXPIRADO: "Expirado",
  BLOQUEADO: "Bloqueado",
  REVOGADO: "Revogado",
  SUBSTITUÍDO: "Substituído",
};

const dateLabel = (value: string | null) =>
  value ? new Date(value).toLocaleDateString("pt-AO", { timeZone: "Africa/Luanda" }) : "—";

export default function SafetyCardsScreen() {
  const c = useThemeColors();
  const { session, loading: sessionLoading } = useSession();
  const load = useCallback(async () => (await listMySafetyCards()).cards, []);
  const cards = useAsync(load, [Boolean(session)]);

  const activeCount = useMemo(
    () => (cards.data ?? []).filter((card) => card.status === "ACTIVO").length,
    [cards.data],
  );

  const requestCard = async () => {
    try {
      await Linking.openURL(WHATSAPP);
    } catch {
      Alert.alert("WhatsApp indisponível", "Não foi possível abrir o WhatsApp neste dispositivo.");
    }
  };

  const shareCard = async (card: NonNullable<typeof cards.data>[number]) => {
    try {
      await Share.share({
        title: "Cartão Bazar Seguro",
        message: [
          "Cartão Bazar Seguro — Bazar do Bié",
          `Titular: ${card.name}`,
          `Categoria: ${card.category}`,
          `Código: ${card.publicCode}`,
          `Estado: ${stateLabel[card.status] ?? card.status}`,
          `Verificação oficial: ${card.verifyUrl}`,
        ].join("\n"),
      });
    } catch {
      Alert.alert("Partilha indisponível", "Não foi possível partilhar os dados do cartão.");
    }
  };

  if (!sessionLoading && !session) {
    return (
      <FormScreen>
        <View className="gap-2">
          <Text className="text-[26px] font-bold text-foreground">Cartões Seguro</Text>
          <Text className="text-[14px] leading-5 text-muted-foreground">
            O Cartão Bazar Seguro é um cartão de identificação para passageiros e motoristas do serviço Bazar Seguro.
            A emissão depende da verificação presencial da identidade e, para motoristas, da aprovação dos documentos.
          </Text>
        </View>
        <View className="items-center gap-3 rounded-card bg-card p-5">
          <View className="h-16 w-16 items-center justify-center rounded-full" style={{ backgroundColor: c.primary + "18" }}>
            <Text className="text-[30px]">🛡</Text>
          </View>
          <Text className="text-center text-[18px] font-bold text-foreground">Solicitar Cartão Seguro</Text>
          <Text className="text-center text-[14px] text-muted-foreground">
            Não é necessário criar uma conta no marketplace para iniciar o pedido. A equipa indicará como apresentar o BI original para validação. A solicitação não significa emissão automática.
          </Text>
          <Button onPress={() => void requestCard()}>Solicitar pelo WhatsApp</Button>
        </View>
        <Text className="text-[12px] text-muted-foreground">
          Se já possui uma conta associada a um cartão digital, entre na conta para consultar o cartão.
        </Text>
      </FormScreen>
    );
  }

  return (
    <FormScreen refreshControl={
      <RefreshControl refreshing={cards.loading && Boolean(cards.data)} onRefresh={cards.reload} tintColor={c.primary} />
    }>
      <View className="gap-2">
        <Text accessibilityRole="header" className="text-[26px] font-bold text-foreground">Cartões Seguro</Text>
        <Text className="text-[14px] leading-5 text-muted-foreground">
          Consulte os cartões associados à sua conta, o estado de validade e o código QR de verificação.
        </Text>
      </View>

      <View className="flex-row gap-2">
        <View className="flex-1 rounded-card bg-card p-3">
          <Text className="text-[12px] text-muted-foreground">Cartões registados</Text>
          <Text className="text-[24px] font-bold text-foreground">{cards.data?.length ?? "—"}</Text>
        </View>
        <View className="flex-1 rounded-card bg-card p-3">
          <Text className="text-[12px] text-muted-foreground">Cartões activos</Text>
          <Text className="text-[24px] font-bold" style={{ color: c.primary }}>{cards.data ? activeCount : "—"}</Text>
        </View>
      </View>

      {cards.loading && !cards.data ? (
        <View className="rounded-card bg-card p-4"><Text className="text-muted-foreground">A carregar os seus cartões…</Text></View>
      ) : cards.failed ? (
        <View className="gap-3 rounded-card bg-card p-4">
          <Text className="font-semibold text-foreground">Não foi possível carregar os cartões.</Text>
          <Button variant="tinted" onPress={cards.reload}>Tentar novamente</Button>
        </View>
      ) : cards.data?.length ? cards.data.map((card) => {
        const active = card.status === "ACTIVO";
        return (
          <View key={card.publicCode} className="overflow-hidden rounded-card border bg-card" style={{ borderColor: active ? c.primary : c.border }}>
            <View className="flex-row items-center justify-between px-4 py-3" style={{ backgroundColor: c.primary + "12" }}>
              <View className="flex-row items-center gap-2">
                <Text className="text-[22px]">🛡</Text>
                <View>
                  <Text className="font-bold text-foreground">BAZAR SEGURO</Text>
                  <Text className="text-[11px] text-muted-foreground">Bazar do Bié · Identificação digital</Text>
                </View>
              </View>
              <View className="rounded-full px-3 py-1" style={{ backgroundColor: active ? c.primary + "20" : c.muted }}>
                <Text className="text-[11px] font-bold" style={{ color: active ? c.primary : c.mutedForeground }}>{stateLabel[card.status] ?? card.status}</Text>
              </View>
            </View>

            <View className="gap-4 p-4">
              <View className="flex-row items-start gap-3">
                <View className="flex-1 gap-1">
                  <Text className="text-[11px] uppercase text-muted-foreground">Titular</Text>
                  <Text className="text-[19px] font-bold text-foreground">{card.name}</Text>
                  <Text className="text-[14px] capitalize text-primary">{card.category}</Text>
                  <Text className="text-[13px] text-muted-foreground">{card.municipality || "Município não indicado"}</Text>
                  {card.vehicleText ? <Text className="text-[12px] text-muted-foreground">{card.vehicleText}</Text> : null}
                </View>
                <View className="items-center rounded-control bg-white p-2">
                  <QRCode value={card.verifyUrl} size={104} ecl="M" />
                  <Text className="mt-1 text-[9px] font-semibold text-black">VERIFICAR</Text>
                </View>
              </View>

              <View className="flex-row gap-2 border-t pt-3" style={{ borderColor: c.border }}>
                <View className="flex-1 gap-1">
                  <Text className="text-[10px] text-muted-foreground">CÓDIGO DO CARTÃO</Text>
                  <Text selectable className="font-bold text-foreground">{card.publicCode}</Text>
                </View>
                <View className="flex-1 gap-1">
                  <Text className="text-[10px] text-muted-foreground">EMISSÃO</Text>
                  <Text className="text-[12px] text-foreground">{dateLabel(card.issuedAt)}</Text>
                </View>
                <View className="flex-1 gap-1">
                  <Text className="text-[10px] text-muted-foreground">VALIDADE</Text>
                  <Text className="text-[12px] text-foreground">{dateLabel(card.expiresAt)}</Text>
                </View>
              </View>
              <Button variant="tinted" onPress={() => void shareCard(card)}>Partilhar dados do cartão</Button>
            </View>
          </View>
        );
      }) : (
        <View className="items-center gap-3 rounded-card bg-card p-5">
          <Text className="text-[28px]">🛡</Text>
          <Text className="text-center text-[18px] font-bold text-foreground">Ainda não existe um cartão emitido</Text>
          <Text className="text-center text-[14px] text-muted-foreground">
            A emissão depende da verificação presencial do BI. Para motoristas, também é necessária a aprovação do cadastro e dos documentos.
          </Text>
          <Button onPress={() => void requestCard()}>Solicitar cartão pelo WhatsApp</Button>
        </View>
      )}
    </FormScreen>
  );
}
