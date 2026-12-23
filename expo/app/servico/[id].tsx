import AsyncStorage from "@react-native-async-storage/async-storage";
import { router, useLocalSearchParams } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Chip } from "@/components/shop/Chip";
import { ServicePhoto } from "@/components/shop/ServicePhoto";
import { Field, LoadFailed, RowsSkeleton } from "@/components/shop/States";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { createServiceRequest, listCompanyServices, type CreateServiceRequestOutput } from "@/lib/api.gen";
import { failureMessage } from "@/lib/errors";
import { kz } from "@/lib/format";
import { success } from "@/lib/haptics";
import { READABLE_WIDTH } from "@/lib/layout";
import { servicePriceLabel } from "@/lib/service-price";
import { useSession } from "@/lib/supabase-auth";
import { symbolProps } from "@/lib/symbols";
import { space, useThemeColors } from "@/lib/theme";
import { useAsync } from "@/lib/use-async";

const CONTACT_KEY = "bazar-checkout-contact-v1";

export default function ServiceScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const { data, failed, loading, reload } = useAsync(listCompanyServices, []);
  const service = data?.services.find((entry) => entry.id === id) ?? null;

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [modality, setModality] = useState<string | null>(null);
  const [optionIndex, setOptionIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [sent, setSent] = useState<CreateServiceRequestOutput | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(CONTACT_KEY)
      .then((raw) => {
        if (!raw) return;
        const saved = JSON.parse(raw) as { name?: string; phone?: string; address?: string; municipality?: string };
        setName((current) => current || saved.name || "");
        setPhone((current) => current || saved.phone || "");
        setLocation((current) => current || [saved.address, saved.municipality].filter(Boolean).join(", "));
      })
      .catch(() => undefined);
  }, []);

  const options = service?.pricingOptions ?? [];
  const pickedModality = modality ?? (service?.modalities.length === 1 ? (service.modalities[0] ?? null) : null);
  const option = optionIndex !== null ? options[optionIndex] : options.length === 1 ? options[0] : undefined;

  const submit = async () => {
    if (!service) return;
    setProblem("");
    if (!session) return router.push("/entrar");
    if (name.trim().length < 2) return setProblem("Indique o seu nome.");
    if (!/^[+0-9() .-]{6,40}$/.test(phone.trim())) return setProblem("Indique um contacto telefónico válido.");
    if (location.trim().length < 4) return setProblem("Indique onde o serviço deve ser prestado.");
    if (service.modalities.length > 1 && !pickedModality) return setProblem("Escolha a modalidade.");
    if (options.length > 1 && !option) return setProblem("Escolha uma opção de preço.");
    setBusy(true);
    try {
      const result = await createServiceRequest({
        serviceId: service.id,
        customerName: name.trim(),
        customerPhone: phone.trim(),
        location: location.trim(),
        ...(pickedModality ? { modality: pickedModality } : {}),
        ...(option
          ? { pricingOption: { label: option.label, billingUnit: option.billing_unit, vehicleType: option.vehicle_type ?? null, washType: option.wash_type ?? null } }
          : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      });
      setSent(result);
      success();
    } catch (error) {
      setProblem(failureMessage(error, "Não foi possível enviar o pedido. Tente novamente."));
    } finally {
      setBusy(false);
    }
  };

  const frame = { width: "100%" as const, maxWidth: READABLE_WIDTH, alignSelf: "center" as const };

  if (sent) {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: c.background }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ ...frame, padding: space.margin, paddingBottom: insets.bottom + space.group, gap: space.inset }}
      >
        <View className="items-center gap-item pt-group">
          <SymbolView {...symbolProps("checkmark.circle")} tintColor={c.primary} size={64} />
          <Text accessibilityRole="header" className="text-center text-[28px] font-bold leading-9 text-foreground">
            Pedido enviado
          </Text>
          <Text className="text-center text-[17px] leading-6 text-muted-foreground">
            A equipa do Bazar do Bié vai contactá-lo sobre {sent.serviceTitle}.
          </Text>
          <Text className="text-[15px] text-muted-foreground" selectable>
            Código do pedido: {sent.requestCode}
          </Text>
        </View>
        <Button onPress={() => router.replace("/pedidos")}>Ver os meus pedidos</Button>
      </ScrollView>
    );
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ ...frame, padding: space.inset, paddingBottom: space.group, gap: space.inset }}
      >
        {loading && !data ? (
          <RowsSkeleton rows={3} />
        ) : failed && !data ? (
          <LoadFailed message="Não foi possível abrir este serviço." onRetry={reload} />
        ) : !service ? (
          <Text className="py-pause text-center text-[17px] text-foreground">Este serviço já não está disponível.</Text>
        ) : (
          <>
            <View className="overflow-hidden rounded-2xl">
              <ServicePhoto uri={service.imageUrl} label={service.title} height={208} />
            </View>
            <View className="gap-stack">
              <Text accessibilityRole="header" className="text-[28px] font-bold leading-9 text-foreground">
                {service.title}
              </Text>
              <Text className="text-[20px] font-bold text-primary">{servicePriceLabel(service.startingPrice)}</Text>
              {service.description ? <Text className="text-[17px] leading-6 text-muted-foreground">{service.description}</Text> : null}
            </View>

            {service.modalities.length > 1 ? (
              <Field label="Modalidade">
                <View className="flex-row flex-wrap gap-stack">
                  {service.modalities.map((entry) => (
                    <Chip key={entry} label={entry} selected={entry === pickedModality} onPress={() => setModality(entry)} />
                  ))}
                </View>
              </Field>
            ) : null}

            {options.length > 0 ? (
              <Field label="Preço">
                <View className="flex-row flex-wrap gap-stack">
                  {options.map((entry, index) => (
                    <Chip
                      key={`${entry.label}-${index}`}
                      label={`${entry.label}${service.priceDisplayEnabled && typeof entry.amount === "number" ? ` · ${kz(entry.amount)}` : ""}`}
                      selected={entry === option}
                      onPress={() => setOptionIndex(index)}
                    />
                  ))}
                </View>
              </Field>
            ) : null}

            <Field label="Nome">
              <Input value={name} onChangeText={setName} autoComplete="name" textContentType="name" placeholder="O seu nome" />
            </Field>
            <Field label="Telefone">
              <Input value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" placeholder="9XX XXX XXX" />
            </Field>
            <Field label="Local do serviço">
              <Input value={location} onChangeText={setLocation} placeholder="Município, bairro, rua" />
            </Field>
            <Field label="Observações (opcional)">
              <Input value={notes} onChangeText={setNotes} multiline className="min-h-[88px]" style={{ textAlignVertical: "top" }} placeholder="O que precisa, datas preferidas…" />
            </Field>
          </>
        )}
      </ScrollView>

      {service ? (
        <View className="gap-stack bg-background px-inset pt-item" style={{ ...frame, paddingBottom: insets.bottom + space.item }}>
          {problem ? <Text className="text-[15px] leading-5 text-destructive">{problem}</Text> : null}
          <Button onPress={submit} disabled={busy}>
            {busy ? "A enviar o pedido…" : session ? "Pedir este serviço" : "Entrar para pedir"}
          </Button>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}
