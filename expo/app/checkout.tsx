import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useMemo, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Toggle } from "@/components/native";
import { Chip } from "@/components/shop/Chip";
import { Field, SectionTitle } from "@/components/shop/States";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { createOrder, getCatalogOptions, type CreateOrderOutput } from "@/lib/api.gen";
import { useCart } from "@/lib/cart";
import { cartTotals, groupBySeller, isDeliveryCovered } from "@/lib/cart-rules";
import { failureMessage } from "@/lib/errors";
import { kz } from "@/lib/format";
import { success } from "@/lib/haptics";
import { paymentLabel } from "@/lib/labels";
import { READABLE_WIDTH } from "@/lib/layout";
import { useSession } from "@/lib/supabase-auth";
import { symbolProps } from "@/lib/symbols";
import { space, useThemeColors } from "@/lib/theme";
import { useAsync } from "@/lib/use-async";

const CONTACT_KEY = "bazar-checkout-contact-v1";
type PaymentMethod = "keche" | "iban" | "express";
const isPaymentMethod = (value: string): value is PaymentMethod => value === "keche" || value === "iban" || value === "express";

type Contact = { name: string; phone: string; alternatePhone: string; province: string; municipality: string; address: string; landmarks: string };
const EMPTY: Contact = { name: "", phone: "", alternatePhone: "", province: "Bié", municipality: "", address: "", landmarks: "" };

export default function CheckoutScreen() {
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const cart = useCart();
  const { session, loading: sessionLoading } = useSession();
  const places = useAsync(getCatalogOptions, []);

  const [contact, setContact] = useState<Contact>(EMPTY);
  const [picking, setPicking] = useState<"province" | "municipality" | null>(null);
  const [methods, setMethods] = useState<Record<string, PaymentMethod>>({});
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [placed, setPlaced] = useState<CreateOrderOutput["orders"] | null>(null);

  // Fields start from the last order's values.
  useEffect(() => {
    AsyncStorage.getItem(CONTACT_KEY)
      .then((raw) => {
        if (raw) setContact((current) => ({ ...current, ...(JSON.parse(raw) as Partial<Contact>) }));
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!sessionLoading && !session && !placed) router.replace({ pathname: "/entrar", params: { next: "checkout" } });
  }, [session, sessionLoading, placed]);

  const set = (patch: Partial<Contact>) => setContact((current) => ({ ...current, ...patch }));

  const provinces = useMemo(() => [...new Set((places.data?.places ?? []).map((place) => place.province))].sort((a, b) => a.localeCompare(b)), [places.data]);
  const municipalities = useMemo(
    () => (places.data?.places ?? []).filter((place) => place.province === contact.province).map((place) => place.municipality),
    [places.data, contact.province],
  );

  const groups = groupBySeller(cart.lines);
  const totals = cartTotals(cart.lines);
  const uncovered = contact.municipality ? cart.lines.filter((line) => !isDeliveryCovered(line, contact.municipality, contact.province)) : [];

  const chosen = (sellerId: string, available: string[]): PaymentMethod | null => {
    const picked = methods[sellerId];
    if (picked && available.includes(picked)) return picked;
    const only = available.filter(isPaymentMethod);
    return only.length === 1 ? (only[0] ?? null) : null;
  };

  const submit = async () => {
    setProblem("");
    if (contact.name.trim().length < 2) return setProblem("Indique o seu nome.");
    if (contact.phone.trim().length < 9) return setProblem("Indique o seu WhatsApp ou telefone principal.");
    if (!contact.municipality) return setProblem("Escolha o município de entrega.");
    if (contact.address.trim().length < 3) return setProblem("Indique a morada de entrega.");
    if (contact.landmarks.trim().length < 3) return setProblem("Indique pontos de referência públicos perto da morada.");
    if (uncovered.length > 0) return setProblem("Há produtos sem entrega no município escolhido. Remova-os do carrinho ou escolha outro município.");
    const items = [];
    for (const group of groups) {
      const method = chosen(group.sellerId, group.methods);
      if (!method) return setProblem(group.methods.length ? `Escolha a forma de pagamento para ${group.sellerName}.` : `${group.sellerName} ainda não definiu formas de pagamento.`);
      for (const line of group.lines) items.push({ productId: line.productId, variantId: line.variantId, quantity: line.quantity, paymentMethod: method });
    }
    setBusy(true);
    try {
      const result = await createOrder({
        items,
        buyerName: contact.name.trim(),
        buyerPhone: contact.phone.trim(),
        buyerAlternatePhone: contact.alternatePhone.trim() || null,
        buyerAddress: contact.address.trim(),
        buyerMunicipality: contact.municipality,
        buyerProvince: contact.province,
        publicLandmarks: contact.landmarks.trim(),
        whatsAppConsent: consent,
      });
      AsyncStorage.setItem(CONTACT_KEY, JSON.stringify(contact)).catch(() => undefined);
      setPlaced(result.orders);
      cart.clear();
      success();
    } catch (error) {
      setProblem(failureMessage(error, "Não foi possível registar a encomenda. Tente novamente."));
    } finally {
      setBusy(false);
    }
  };

  const frame = { width: "100%" as const, maxWidth: READABLE_WIDTH, alignSelf: "center" as const };

  if (placed) {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: c.background }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ ...frame, padding: space.margin, paddingBottom: insets.bottom + space.group, gap: space.inset }}
      >
        <View className="items-center gap-item pt-group">
          <SymbolView {...symbolProps("checkmark.circle")} tintColor={c.primary} size={64} />
          <Text accessibilityRole="header" className="text-center text-[28px] font-bold leading-9 text-foreground">
            Encomenda registada
          </Text>
          <Text className="text-center text-[17px] leading-6 text-muted-foreground">O vendedor vai entrar em contacto em breve.</Text>
        </View>
        <View className="gap-item pt-inset">
          {placed.map((order) => (
            <View key={order.id} className="gap-inline rounded-card bg-card p-inset">
              <Text className="text-[17px] font-semibold text-foreground">
                {order.quantity} × {order.productName}
              </Text>
              {order.trackingCode ? (
                <Text className="text-[15px] text-muted-foreground" selectable>
                  Código de acompanhamento: {order.trackingCode}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
        <Button onPress={() => router.replace("/pedidos")}>Ver os meus pedidos</Button>
        <Button variant="ghost" onPress={() => router.replace("/")}>
          Continuar a comprar
        </Button>
      </ScrollView>
    );
  }

  if (cart.ready && cart.lines.length === 0) {
    return (
      <View style={{ flex: 1, backgroundColor: c.background }} className="items-center justify-center gap-item p-margin">
        <Text className="text-center text-[17px] text-foreground">O carrinho está vazio.</Text>
        <Button variant="tinted" onPress={() => router.replace("/")}>
          Ver produtos
        </Button>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ ...frame, padding: space.inset, paddingBottom: space.group, gap: space.inset }}
      >
        <SectionTitle>Contacto</SectionTitle>
        <Field label="Nome">
          <Input value={contact.name} onChangeText={(name) => set({ name })} autoComplete="name" textContentType="name" placeholder="O seu nome" />
        </Field>
        <Field label="WhatsApp / telefone principal">
          <Input
            value={contact.phone}
            onChangeText={(phone) => set({ phone })}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            placeholder="9XX XXX XXX"
          />
        </Field>
        <Field label="Telefone alternativo (opcional)">
          <Input value={contact.alternatePhone} onChangeText={(alternatePhone) => set({ alternatePhone })} keyboardType="phone-pad" placeholder="9XX XXX XXX" />
        </Field>

        <View className="pt-inset">
          <SectionTitle>Entrega</SectionTitle>
        </View>
        <Field label="Província">
          <Button variant="tinted" onPress={() => setPicking(picking === "province" ? null : "province")}>
            {contact.province || "Escolher província"}
          </Button>
          {picking === "province" ? (
            <View className="flex-row flex-wrap gap-stack">
              {provinces.map((province) => (
                <Chip
                  key={province}
                  label={province}
                  selected={province === contact.province}
                  onPress={() => {
                    set({ province, municipality: province === contact.province ? contact.municipality : "" });
                    setPicking("municipality");
                  }}
                />
              ))}
            </View>
          ) : null}
        </Field>
        <Field label="Município">
          <Button variant="tinted" onPress={() => setPicking(picking === "municipality" ? null : "municipality")}>
            {contact.municipality || "Escolher município"}
          </Button>
          {picking === "municipality" ? (
            <View className="flex-row flex-wrap gap-stack">
              {municipalities.map((municipality) => (
                <Chip
                  key={municipality}
                  label={municipality}
                  selected={municipality === contact.municipality}
                  onPress={() => {
                    set({ municipality });
                    setPicking(null);
                  }}
                />
              ))}
              {places.failed ? <Text className="text-[15px] text-destructive">Não foi possível carregar os municípios.</Text> : null}
            </View>
          ) : null}
        </Field>
        <Field label="Morada de entrega">
          <Input value={contact.address} onChangeText={(address) => set({ address })} autoComplete="street-address" placeholder="Bairro, rua, casa" />
        </Field>
        <Field label="Pontos de referência" hint="Um lugar público perto da morada, para o vendedor a encontrar.">
          <Input value={contact.landmarks} onChangeText={(landmarks) => set({ landmarks })} placeholder="Perto da escola, do mercado…" />
        </Field>
        {uncovered.length > 0 ? (
          <Text className="text-[15px] leading-5 text-destructive">
            Sem entrega em {contact.municipality}: {uncovered.map((line) => line.name).join(", ")}.
          </Text>
        ) : null}

        <View className="pt-inset">
          <SectionTitle>Pagamento</SectionTitle>
        </View>
        {groups.map((group) => (
          <View key={group.sellerId} className="gap-stack">
            <Text className="text-[15px] font-semibold text-foreground">{group.sellerName}</Text>
            <Text className="text-[13px] text-muted-foreground">
              {group.lines.map((line) => `${line.quantity} × ${line.name}${line.variantLabel ? ` (${line.variantLabel})` : ""}`).join(", ")}
            </Text>
            {group.methods.filter(isPaymentMethod).length > 0 ? (
              <View className="flex-row flex-wrap gap-stack">
                {group.methods.filter(isPaymentMethod).map((method) => (
                  <Chip
                    key={method}
                    label={paymentLabel[method] ?? method}
                    selected={chosen(group.sellerId, group.methods) === method}
                    onPress={() => setMethods((current) => ({ ...current, [group.sellerId]: method }))}
                  />
                ))}
              </View>
            ) : (
              <Text className="text-[15px] text-destructive">Este vendedor ainda não definiu formas de pagamento.</Text>
            )}
          </View>
        ))}

        <Toggle
          label="Receber confirmação no WhatsApp"
          detail="Enviamos uma mensagem para o seu número principal."
          value={consent}
          onChange={setConsent}
        />
      </ScrollView>

      <View className="gap-stack bg-background px-inset pt-item" style={{ ...frame, paddingBottom: insets.bottom + space.item }}>
        {problem ? <Text className="text-[15px] leading-5 text-destructive">{problem}</Text> : null}
        <View className="flex-row items-baseline justify-between gap-item">
          <Text className="flex-1 text-[15px] text-muted-foreground">
            Total{totals.delivery > 0 ? ` (entrega ${kz(totals.delivery)})` : ""}
          </Text>
          <Text className="text-[22px] font-bold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
            {kz(totals.total)}
          </Text>
        </View>
        <Button onPress={submit} disabled={busy}>
          {busy ? "A registar a encomenda…" : "Confirmar encomenda"}
        </Button>
      </View>
    </KeyboardAvoidingView>
  );
}
