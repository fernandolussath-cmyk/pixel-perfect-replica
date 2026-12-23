import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, View } from "react-native";
import { useLocalSearchParams } from "expo-router";

import { FormScreen } from "@/components/shop/FormScreen";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { trackExpressDelivery, trackOrder, type TrackExpressDeliveryOutput, type TrackOrderOutput } from "@/lib/api.gen";
import { useThemeColors } from "@/lib/theme";

type TrackingKind = "order" | "express";
const statusLabel: Record<string, string> = {
  pendente: "Pendente", confirmado: "Confirmada", em_preparacao: "Em preparação",
  pronto: "Pronta", a_caminho: "A caminho", em_transito: "Em trânsito",
  entregue: "Entregue", concluida: "Concluída", cancelado: "Cancelada",
  em_recolha: "A aguardar recolha", recolhido: "Recolhida", em_entrega: "Em entrega",
};

export default function TrackScreen() {
  const c = useThemeColors();
  const params = useLocalSearchParams<{ code?: string; type?: string }>();
  const [kind, setKind] = useState<TrackingKind>(params.type === "express" ? "express" : "order");
  const [code, setCode] = useState(params.code ?? "");
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<TrackOrderOutput | TrackExpressDeliveryOutput | null>(null);

  useEffect(() => {
    if (params.code) setCode(params.code);
    if (params.type === "express" || params.type === "order") setKind(params.type);
  }, [params.code, params.type]);

  const search = async () => {
    if (code.trim().length < 3 || (kind === "order" && phone.trim().length < 6)) {
      Alert.alert("Dados em falta", kind === "order" ? "Indique o código e o telefone usado na compra." : "Indique o código de acompanhamento.");
      return;
    }
    setLoading(true);
    setResult(null);
    try {
      const data = kind === "express"
        ? await trackExpressDelivery({ trackingCode: code.trim().toUpperCase() })
        : await trackOrder({ trackingCode: code.trim().toUpperCase(), buyerPhone: phone.trim() });
      setResult(data);
    } catch (error) {
      Alert.alert("Não foi encontrada", error instanceof Error ? error.message : "Confirme os dados e tente novamente.");
    } finally {
      setLoading(false);
    }
  };

  const history = result?.history ?? [];
  const productName = result && "productName" in result ? result.productName : null;
  const pickup = result && "pickupAddress" in result ? result.pickupAddress : null;
  const destination = result && "deliveryAddress" in result ? result.deliveryAddress : null;

  return (
    <FormScreen>
      <View className="gap-2">
        <Text className="text-[24px] font-bold text-foreground">Acompanhar encomenda</Text>
        <Text className="text-[14px] text-muted-foreground">Consulte o estado da sua compra ou da entrega Express directamente no aplicativo.</Text>
      </View>
      <View className="flex-row gap-2">
        {([{ value: "order", label: "Compra" }, { value: "express", label: "Bazar Express" }] as const).map((option) => (
          <Pressable key={option.value} onPress={() => { setKind(option.value); setResult(null); }} className="flex-1 rounded-control p-3 items-center" style={{ backgroundColor: kind === option.value ? c.primary : c.card }}>
            <Text className="font-semibold" style={{ color: kind === option.value ? c.primaryForeground : c.foreground }}>{option.label}</Text>
          </Pressable>
        ))}
      </View>
      <View className="gap-3 rounded-card bg-card p-4">
        <Input value={code} onChangeText={setCode} placeholder="Código de acompanhamento" autoCapitalize="characters" />
        {kind === "order" ? <Input value={phone} onChangeText={setPhone} placeholder="Telefone usado na compra" keyboardType="phone-pad" /> : null}
        <Button disabled={loading} onPress={search}>{loading ? "A consultar..." : "Consultar estado"}</Button>
      </View>
      {loading ? <ActivityIndicator color={c.primary} /> : null}
      {result ? (
        <View className="gap-3 rounded-card bg-card p-4">
          <Text className="text-[18px] font-bold text-foreground">{productName ?? "Entrega Bazar Express"}</Text>
          <Text className="text-[13px] text-muted-foreground">Código: {result.trackingCode}</Text>
          <View className="rounded-control bg-muted p-3">
            <Text className="text-[12px] text-muted-foreground">Estado actual</Text>
            <Text className="text-[20px] font-bold text-primary">{statusLabel[result.status] ?? result.status.replaceAll("_", " ")}</Text>
          </View>
          {pickup ? <Text className="text-[14px] text-foreground">Recolha: {pickup}</Text> : null}
          {destination ? <Text className="text-[14px] text-foreground">Destino: {destination}</Text> : null}
          <Text className="font-semibold text-foreground">Histórico de actualizações</Text>
          {history.length ? history.map((event, index) => {
            const date = "createdAt" in event ? event.createdAt : event.at;
            return <View key={`${event.status}-${index}`} className="flex-row gap-3">
              <View className="w-3 items-center"><View className="h-3 w-3 rounded-full bg-primary" />{index < history.length - 1 ? <View className="h-8 w-[2px] bg-border" /> : null}</View>
              <View className="flex-1 gap-1 pb-3">
                <Text className="font-semibold text-foreground">{statusLabel[event.status] ?? event.status.replaceAll("_", " ")}</Text>
                <Text className="text-[12px] text-muted-foreground">{date ? new Date(date).toLocaleString("pt-AO") : "Data indisponível"}</Text>
              </View>
            </View>;
          }) : <Text className="text-[13px] text-muted-foreground">Ainda não existem actualizações de histórico.</Text>}
        </View>
      ) : null}
    </FormScreen>
  );
}
