import { Image } from "expo-image";
import { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, View } from "react-native";

import { FormScreen } from "@/components/shop/FormScreen";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { createFoodOrder, listFood, type ListFoodOutput } from "@/lib/api.gen";
import { useThemeColors } from "@/lib/theme";

const money = (value: number) => `${new Intl.NumberFormat("pt-AO").format(value)} Kz`;

export default function FoodScreen() {
  const c = useThemeColors();
  const [data, setData] = useState<ListFoodOutput | null>(null);
  const [loading, setLoading] = useState(true);
  const [restaurantId, setRestaurantId] = useState("");
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [fulfillment, setFulfillment] = useState<"levantamento" | "entrega_restaurante" | "expresso">("levantamento");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("Dinheiro");
  const [sending, setSending] = useState(false);

  useEffect(() => {
    listFood().then((result) => {
      setData(result);
      if (result.restaurants[0]) {
        setRestaurantId(result.restaurants[0].id);
        setPaymentMethod(result.restaurants[0].paymentMethods[0] ?? "Dinheiro");
      }
    }).catch(() => Alert.alert("Alimentação", "Não foi possível carregar os restaurantes. Verifique a ligação e tente novamente."))
      .finally(() => setLoading(false));
  }, []);

  const restaurant = data?.restaurants.find((item) => item.id === restaurantId);
  const menu = useMemo(() => (data?.items ?? []).filter((item) => item.restaurantId === restaurantId), [data, restaurantId]);
  const selected = menu.filter((item) => (quantities[item.id] ?? 0) > 0);
  const total = selected.reduce((sum, item) => sum + item.priceKz * (quantities[item.id] ?? 0), 0);

  const changeRestaurant = (id: string) => {
    setRestaurantId(id);
    setQuantities({});
    const next = data?.restaurants.find((item) => item.id === id);
    setPaymentMethod(next?.paymentMethods[0] ?? "Dinheiro");
  };

  const submit = async () => {
    if (!restaurant || !selected.length || name.trim().length < 2 || phone.trim().length < 6) {
      Alert.alert("Dados em falta", "Escolha os pratos e preencha o nome e o telefone.");
      return;
    }
    if (fulfillment !== "levantamento" && address.trim().length < 3) {
      Alert.alert("Morada necessária", "Indique a morada para a entrega.");
      return;
    }
    setSending(true);
    try {
      await createFoodOrder({
        restaurantId,
        name: name.trim(),
        phone: phone.trim(),
        fulfillment,
        address: address.trim(),
        notes: notes.trim(),
        paymentMethod,
        items: selected.map((item) => ({ id: item.id, quantity: quantities[item.id] ?? 1 })),
      });
      Alert.alert("Pedido enviado", "O restaurante recebeu o pedido. Consulte os seus pedidos para acompanhar a confirmação.");
      setQuantities({});
      setNotes("");
    } catch (error) {
      Alert.alert("Não foi possível enviar", error instanceof Error ? error.message : "Tente novamente.");
    } finally {
      setSending(false);
    }
  };

  if (loading) return <View className="flex-1 items-center justify-center bg-background"><ActivityIndicator color={c.primary} /></View>;

  return (
    <FormScreen>
      <View className="gap-2">
        <Text className="text-[24px] font-bold text-foreground">Alimentação</Text>
        <Text className="text-[14px] text-muted-foreground">Explore restaurantes, escolha os pratos e envie o pedido directamente pelo aplicativo.</Text>
      </View>
      {!data?.restaurants.length ? (
        <View className="rounded-card bg-card p-4 gap-2">
          <Text className="text-[17px] font-semibold text-foreground">Ainda não há restaurantes disponíveis</Text>
          <Text className="text-[14px] text-muted-foreground">Os restaurantes aprovados aparecerão aqui quando publicarem o seu menu.</Text>
        </View>
      ) : (
        <>
          <View className="gap-2">
            <Text className="text-[17px] font-semibold text-foreground">Restaurantes</Text>
            {data.restaurants.map((item) => (
              <Pressable key={item.id} onPress={() => changeRestaurant(item.id)} className="flex-row items-center gap-3 rounded-card bg-card p-3" style={{ borderWidth: restaurantId === item.id ? 2 : 1, borderColor: restaurantId === item.id ? c.primary : c.border }}>
                {item.logoUrl ? <Image source={{ uri: item.logoUrl }} style={{ width: 54, height: 54, borderRadius: 12 }} contentFit="cover" /> : <View className="h-[54px] w-[54px] rounded-[12px] bg-muted items-center justify-center"><Text className="text-[22px]">🍽</Text></View>}
                <View className="flex-1 gap-1">
                  <Text className="font-semibold text-foreground">{item.name}</Text>
                  <Text className="text-[12px] text-muted-foreground">{item.municipality}{item.address ? ` · ${item.address}` : ""}</Text>
                  <Text className="text-[12px]" style={{ color: item.isOpen ? c.primary : c.mutedForeground }}>{item.isOpen ? "Aberto" : "Fechado"}</Text>
                </View>
                {restaurantId === item.id ? <Text className="font-semibold text-primary">Seleccionado</Text> : null}
              </Pressable>
            ))}
          </View>
          {restaurant ? (
            <>
              <View className="gap-2">
                <Text className="text-[17px] font-semibold text-foreground">Menu de {restaurant.name}</Text>
                {menu.length ? menu.map((item) => (
                  <View key={item.id} className="flex-row items-center gap-3 rounded-card bg-card p-3">
                    {item.imageUrl ? <Image source={{ uri: item.imageUrl }} style={{ width: 76, height: 76, borderRadius: 12 }} contentFit="cover" /> : <View className="h-[76px] w-[76px] rounded-[12px] bg-muted items-center justify-center"><Text>Prato</Text></View>}
                    <View className="flex-1 gap-1">
                      <Text className="font-semibold text-foreground">{item.title}</Text>
                      {item.description ? <Text className="text-[12px] text-muted-foreground" numberOfLines={2}>{item.description}</Text> : null}
                      <Text className="font-bold text-primary">{money(item.priceKz)}</Text>
                    </View>
                    <View className="flex-row items-center gap-2">
                      <Pressable accessibilityLabel={`Retirar ${item.title}`} onPress={() => setQuantities((q) => ({ ...q, [item.id]: Math.max(0, (q[item.id] ?? 0) - 1) }))} className="h-9 w-9 items-center justify-center rounded-full bg-muted"><Text className="text-[18px] text-foreground">−</Text></Pressable>
                      <Text className="min-w-[16px] text-center font-semibold text-foreground">{quantities[item.id] ?? 0}</Text>
                      <Pressable accessibilityLabel={`Adicionar ${item.title}`} onPress={() => setQuantities((q) => ({ ...q, [item.id]: Math.min(99, (q[item.id] ?? 0) + 1) }))} className="h-9 w-9 items-center justify-center rounded-full bg-primary"><Text className="text-[18px] text-primary-foreground">+</Text></Pressable>
                    </View>
                  </View>
                )) : <Text className="text-[14px] text-muted-foreground">Este restaurante ainda não publicou pratos disponíveis.</Text>}
              </View>
              <View className="gap-3 rounded-card bg-card p-4">
                <Text className="text-[17px] font-semibold text-foreground">Finalizar pedido</Text>
                <Input value={name} onChangeText={setName} placeholder="Nome completo" />
                <Input value={phone} onChangeText={setPhone} placeholder="Telefone" keyboardType="phone-pad" />
                <Text className="font-medium text-foreground">Como pretende receber?</Text>
                {([{ value: "levantamento", label: "Levantar no restaurante" }, { value: "entrega_restaurante", label: "Entrega do restaurante" }, { value: "expresso", label: "Entrega Bazar Express" }] as const).map((option) => (
                  <Pressable key={option.value} onPress={() => setFulfillment(option.value)} className="flex-row items-center gap-2"><Text className="text-primary">{fulfillment === option.value ? "◉" : "○"}</Text><Text className="text-foreground">{option.label}</Text></Pressable>
                ))}
                {fulfillment !== "levantamento" ? <Input value={address} onChangeText={setAddress} placeholder="Morada de entrega" /> : null}
                <Text className="font-medium text-foreground">Pagamento</Text>
                {restaurant.paymentMethods.map((method) => <Pressable key={method} onPress={() => setPaymentMethod(method)} className="flex-row items-center gap-2"><Text className="text-primary">{paymentMethod === method ? "◉" : "○"}</Text><Text className="text-foreground">{method}</Text></Pressable>)}
                {restaurant.paymentInstructions ? <Text className="text-[12px] text-muted-foreground">{restaurant.paymentInstructions}</Text> : null}
                <Input value={notes} onChangeText={setNotes} placeholder="Observações (opcional)" multiline />
                <View className="flex-row items-center justify-between"><Text className="font-semibold text-foreground">Total estimado</Text><Text className="text-[18px] font-bold text-primary">{money(total)}</Text></View>
                <Button disabled={sending || !selected.length || !restaurant.isOpen} onPress={submit}>{sending ? "A enviar..." : restaurant.isOpen ? "Enviar pedido" : "Restaurante fechado"}</Button>
              </View>
            </>
          ) : null}
        </>
      )}
    </FormScreen>
  );
}
