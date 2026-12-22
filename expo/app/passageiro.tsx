import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { FormScreen } from "@/components/shop/FormScreen";
import { SelectField } from "@/components/shop/SelectField";
import { Field, LoadFailed, RowsSkeleton } from "@/components/shop/States";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { getPassengerProfile, savePassengerProfile } from "@/lib/api.gen";
import { failureMessage } from "@/lib/errors";
import { usePlaces } from "@/lib/places";
import { biStatusLabels } from "@/lib/ride-labels";
import { useSession } from "@/lib/supabase-auth";
import { symbolProps } from "@/lib/symbols";
import { useThemeColors } from "@/lib/theme";
import { useAsync } from "@/lib/use-async";

export default function PassengerScreen() {
  const c = useThemeColors();
  const toast = useToast();
  const { session, loading } = useSession();
  const signedIn = Boolean(session);
  const places = usePlaces();
  const profile = useAsync(async () => (signedIn ? (await getPassengerProfile()).passenger : null), [signedIn]);

  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [biNumber, setBiNumber] = useState("");
  const [province, setProvince] = useState("");
  const [municipality, setMunicipality] = useState("");
  const [terms, setTerms] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState("");
  const [biStatus, setBiStatus] = useState("");

  const saved = profile.data;
  useEffect(() => {
    if (!saved) return;
    setFullName(saved.fullName);
    setPhone(saved.phone);
    setBiNumber(saved.biNumber);
    setProvince(saved.province);
    setMunicipality(saved.municipality);
    setBiStatus(saved.biStatus);
    setTerms(true);
  }, [saved]);

  if (!signedIn && !loading) {
    return (
      <FormScreen>
        <View className="gap-item">
          <Text className="text-[17px] leading-6 text-foreground">Entre na sua conta para criar o cadastro de passageiro e pedir viagens.</Text>
          <Button onPress={() => router.push("/entrar")}>Entrar ou criar conta</Button>
        </View>
      </FormScreen>
    );
  }

  if (profile.loading && !saved) {
    return (
      <FormScreen>
        <RowsSkeleton rows={4} />
      </FormScreen>
    );
  }

  if (profile.failed && !saved) {
    return (
      <FormScreen>
        <LoadFailed message="Não foi possível carregar o seu cadastro." onRetry={() => void profile.reload()} />
      </FormScreen>
    );
  }

  const bi = biNumber.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  const save = async () => {
    setProblem("");
    if (fullName.trim().length < 3) return setProblem("Indique o nome completo.");
    if (phone.trim().length < 6) return setProblem("Indique um telefone válido.");
    if (bi.length !== 14) return setProblem("O número do BI deve ter exactamente 14 caracteres.");
    if (!province || !municipality) return setProblem("Escolha a província e o município.");
    if (!terms) return setProblem("Aceite as regras do serviço para continuar.");
    setSaving(true);
    try {
      const result = await savePassengerProfile({ fullName: fullName.trim(), phone: phone.trim(), biNumber: bi, province, municipality, termsAccepted: true });
      setBiStatus(result.passenger.biStatus);
      toast.show({ message: "Cadastro guardado" });
    } catch (error) {
      setProblem(failureMessage(error, "Não foi possível guardar o cadastro. Tente novamente."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormScreen>
      {biStatus ? (
        <View className="flex-row items-center gap-item rounded-card bg-card p-inset">
          <SymbolView {...symbolProps(biStatus === "verificado" ? "checkmark.circle" : "clock")} tintColor={c.primary} size={24} />
          <Text className="flex-1 text-[15px] leading-5 text-foreground">{biStatusLabels[biStatus] ?? "Estado do BI actualizado"}</Text>
        </View>
      ) : (
        <Text className="text-[17px] leading-6 text-foreground">
          Para pedir viagens, registe os seus dados. A administração verifica o Bilhete de Identidade antes da primeira viagem.
        </Text>
      )}

      <View className="gap-inset">
        <Field label="Nome completo">
          <Input value={fullName} onChangeText={setFullName} autoComplete="name" textContentType="name" maxLength={120} />
        </Field>
        <Field label="Telefone">
          <Input value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" maxLength={40} />
        </Field>
        <Field label="Número do BI" hint="14 caracteres, como está no Bilhete de Identidade.">
          <Input value={biNumber} onChangeText={setBiNumber} autoCapitalize="characters" autoCorrect={false} maxLength={20} />
        </Field>
        <Field label="Província">
          <SelectField
            label="Província"
            placeholder="Escolher província"
            value={province}
            options={places.provinces.map((name) => ({ value: name, label: name }))}
            onChange={(value) => {
              setProvince(value);
              setMunicipality("");
            }}
          />
        </Field>
        <Field label="Município">
          <SelectField
            label="Município"
            placeholder="Escolher município"
            value={municipality}
            disabled={!province}
            options={places.municipalitiesOf(province).map((name) => ({ value: name, label: name }))}
            onChange={setMunicipality}
          />
        </Field>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: terms }}
          onPress={() => setTerms((value) => !value)}
          className="min-h-[44px] flex-row items-center gap-item active:opacity-80"
        >
          <SymbolView {...symbolProps(terms ? "checkmark.circle" : "circle")} tintColor={terms ? c.primary : c.mutedForeground} size={24} />
          <Text className="flex-1 text-[15px] leading-5 text-foreground">
            Aceito as regras do serviço: os dados são verdadeiros e o BI original será apresentado quando pedido.
          </Text>
        </Pressable>
      </View>

      <View className="gap-item">
        {problem ? <Text className="text-[15px] text-destructive">{problem}</Text> : null}
        <Button className="min-h-[52px]" disabled={saving} onPress={save}>
          {saving ? "A guardar…" : "Guardar cadastro"}
        </Button>
      </View>
    </FormScreen>
  );
}
