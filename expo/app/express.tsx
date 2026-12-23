import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, View } from "react-native";

import { FormScreen } from "@/components/shop/FormScreen";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { createExpressDelivery, getExpressPrices } from "@/lib/api.gen";
import { useThemeColors } from "@/lib/theme";
import { router } from "expo-router";

const money = (value: number) => `${new Intl.NumberFormat("pt-AO").format(value)} Kz`;

export default function ExpressScreen() {
  const c = useThemeColors();
  const [estimate, setEstimate] = useState<number | null>(null);
  const [loadingPrice, setLoadingPrice] = useState(true);
  const [sending, setSending] = useState(false);
  const [senderName, setSenderName] = useState("");
  const [senderPhone, setSenderPhone] = useState("");
  const [pickupAddress, setPickupAddress] = useState("");
  const [pickupReference, setPickupReference] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryReference, setDeliveryReference] = useState("");
  const [packageType, setPackageType] = useState("Encomenda");
  const [packageDescription, setPackageDescription] = useState("");
  const [packageQuantity, setPackageQuantity] = useState("1");
  const [notes, setNotes] = useState("");
  const [trackingCode, setTrackingCode] = useState("");

  useEffect(() => {
    getExpressPrices().then((result) => setEstimate(result.estimatedPrice)).catch(() => setEstimate(null)).finally(() => setLoadingPrice(false));
  }, []);

  const submit = async () => {
    const quantity = Number(packageQuantity);
    if ([senderName, recipientName].some((value) => value.trim().length < 2) ||
        [senderPhone, recipientPhone].some((value) => value.trim().length < 6) ||
        pickupAddress.trim().length < 3 || deliveryAddress.trim().length < 3 ||
        packageType.trim().length < 2 || !Number.isInteger(quantity) || quantity < 1) {
      Alert.alert("Verifique os dados", "Preencha os nomes, telefones, moradas e dados da encomenda.");
      return;
    }
    setSending(true);
    try {
      const result = await createExpressDelivery({
        senderName: senderName.trim(), senderPhone: senderPhone.trim(),
        pickupAddress: pickupAddress.trim(), pickupReference: pickupReference.trim(),
        recipientName: recipientName.trim(), recipientPhone: recipientPhone.trim(),
        deliveryAddress: deliveryAddress.trim(), deliveryReference: deliveryReference.trim(),
        packageType: packageType.trim(), packageDescription: packageDescription.trim(),
        packageQuantity: quantity, notes: notes.trim(),
      });
      setTrackingCode(result.trackingCode);
      Alert.alert("Pedido registado", `Código de acompanhamento: ${result.trackingCode}`);
    } catch (error) {
      Alert.alert("Não foi possível solicitar", error instanceof Error ? error.message : "Tente novamente.");
    } finally {
      setSending(false);
    }
  };

  if (trackingCode) return (
    <FormScreen>
      <View className="items-center gap-3 rounded-card bg-card p-5">
        <Text className="text-[22px] font-bold text-foreground">Pedido registado</Text>
        <Text className="text-center text-[14px] text-muted-foreground">Guarde este código para acompanhar a entrega.</Text>
        <Text selectable className="text-[24px] font-bold text-primary">{trackingCode}</Text>
        <Button onPress={() => router.push({ pathname: "/acompanhar", params: { code: trackingCode, type: "express" } })}>Acompanhar entrega</Button>
        <Button variant="tinted" onPress={() => setTrackingCode("")}>Registar outra entrega</Button>
      </View>
    </FormScreen>
  );

  return (
    <FormScreen>
      <View className="gap-2">
        <Text className="text-[24px] font-bold text-foreground">Bazar Express</Text>
        <Text className="text-[14px] text-muted-foreground">Solicite a recolha e entrega de encomendas sem sair do aplicativo.</Text>
      </View>
      <View className="rounded-card bg-card p-4 gap-1">
        <Text className="text-[13px] text-muted-foreground">Preço base estimado</Text>
        {loadingPrice ? <ActivityIndicator color={c.primary} /> : <Text className="text-[22px] font-bold text-primary">{estimate !== null ? money(estimate) : "Consulte após registar"}</Text>}
        <Text className="text-[12px] text-muted-foreground">O valor final será confirmado no processamento da entrega.</Text>
      </View>
      <View className="gap-3 rounded-card bg-card p-4">
        <Text className="text-[18px] font-semibold text-foreground">Dados de recolha</Text>
        <Input value={senderName} onChangeText={setSenderName} placeholder="Nome do remetente" />
        <Input value={senderPhone} onChangeText={setSenderPhone} placeholder="Telefone do remetente" keyboardType="phone-pad" />
        <Input value={pickupAddress} onChangeText={setPickupAddress} placeholder="Morada de recolha" />
        <Input value={pickupReference} onChangeText={setPickupReference} placeholder="Ponto de referência (opcional)" />
      </View>
      <View className="gap-3 rounded-card bg-card p-4">
        <Text className="text-[18px] font-semibold text-foreground">Dados de entrega</Text>
        <Input value={recipientName} onChangeText={setRecipientName} placeholder="Nome do destinatário" />
        <Input value={recipientPhone} onChangeText={setRecipientPhone} placeholder="Telefone do destinatário" keyboardType="phone-pad" />
        <Input value={deliveryAddress} onChangeText={setDeliveryAddress} placeholder="Morada de entrega" />
        <Input value={deliveryReference} onChangeText={setDeliveryReference} placeholder="Ponto de referência (opcional)" />
      </View>
      <View className="gap-3 rounded-card bg-card p-4">
        <Text className="text-[18px] font-semibold text-foreground">Detalhes da encomenda</Text>
        <Input value={packageType} onChangeText={setPackageType} placeholder="Tipo de volume" />
        <Input value={packageDescription} onChangeText={setPackageDescription} placeholder="Descrição (opcional)" />
        <Input value={packageQuantity} onChangeText={setPackageQuantity} placeholder="Quantidade" keyboardType="number-pad" />
        <Input value={notes} onChangeText={setNotes} placeholder="Instruções adicionais (opcional)" multiline />
        <Button disabled={sending} onPress={submit}>{sending ? "A registar..." : "Solicitar entrega"}</Button>
      </View>
    </FormScreen>
  );
}
