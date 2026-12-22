import AsyncStorage from "@react-native-async-storage/async-storage";
import { Image } from "expo-image";
import { router, useFocusEffect } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, View } from "react-native";

import { Chip } from "@/components/shop/Chip";
import { Field, LoadFailed, RowsSkeleton } from "@/components/shop/States";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import {
  cancelRide,
  createRide,
  getPassengerProfile,
  getRide,
  listNearbyDrivers,
  quoteRide,
  respondRideProposal,
  reviewRide,
  searchRidePlaces,
  sendRideEmergency,
  type GetRideOutput,
  type ListNearbyDriversOutput,
  type QuoteRideOutput,
  type SearchRidePlacesOutput,
} from "@/lib/api.gen";
import { failureMessage } from "@/lib/errors";
import { kz } from "@/lib/format";
import { success } from "@/lib/haptics";
import { READABLE_WIDTH } from "@/lib/layout";
import { currentPosition } from "@/lib/location";
import { ACTIVE_RIDE, biStatusLabels, ENDED_RIDE, rideStatusLabel, WAITING_RIDE } from "@/lib/ride-labels";
import { useSession } from "@/lib/supabase-auth";
import { symbolProps } from "@/lib/symbols";
import { useTabInsets } from "@/lib/tab-insets";
import { space, useThemeColors } from "@/lib/theme";
import { useAsync } from "@/lib/use-async";

type Driver = ListNearbyDriversOutput["drivers"][number];
type Place = SearchRidePlacesOutput["places"][number];
type RideRef = { requestId: string; token: string };
type Pickup = { lat: number; lng: number; label: string };

const RIDE_KEY = "mototaxi-ride-v1";
const PAYMENTS = ["Dinheiro", "Multicaixa Express", "Transferência bancária", "TPA"] as const;
type Payment = (typeof PAYMENTS)[number];

function Card({ children }: { children: React.ReactNode }) {
  return <View className="gap-item rounded-card bg-card p-inset">{children}</View>;
}

function DriverRow({ driver, onPress }: { driver: Driver; onPress: () => void }) {
  const c = useThemeColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Escolher ${driver.fullName}, a ${driver.distanceKm} quilómetros`}
      onPress={onPress}
      className="min-h-[72px] flex-row items-center gap-item rounded-card bg-card p-item active:opacity-80"
    >
      {driver.photoUrl ? (
        <Image source={{ uri: driver.photoUrl }} style={{ width: 56, height: 56, borderRadius: 28 }} contentFit="cover" accessibilityLabel="" />
      ) : (
        <View className="h-[56px] w-[56px] items-center justify-center rounded-full bg-muted">
          <SymbolView {...symbolProps("person")} tintColor={c.mutedForeground} size={26} />
        </View>
      )}
      <View className="flex-1 gap-inline">
        <Text className="text-[17px] font-semibold text-foreground">{driver.fullName}</Text>
        <Text className="text-[13px] text-muted-foreground">
          {driver.rating > 0 ? `${driver.rating.toFixed(1)} de 5 · ` : ""}
          {driver.tripsCount} viagens · {driver.vehicleText || "Veículo sem identificação indicada"}
        </Text>
        <Text className="text-[13px] text-muted-foreground">Aceita: {driver.acceptedPaymentMethods.join(", ")}</Text>
      </View>
      <Text className="text-[15px] font-bold text-primary" style={{ fontVariant: ["tabular-nums"] }}>
        {driver.distanceKm} km
      </Text>
    </Pressable>
  );
}

export default function MototaxiScreen() {
  const c = useThemeColors();
  const pad = useTabInsets();
  const toast = useToast();
  const { session, loading: sessionLoading } = useSession();
  const signedIn = Boolean(session);

  const [pickup, setPickup] = useState<Pickup | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationProblem, setLocationProblem] = useState("");
  const [pickupQuery, setPickupQuery] = useState("");
  const [pickupPlaces, setPickupPlaces] = useState<Place[]>([]);
  const [vehicleType, setVehicleType] = useState<"moto" | "carro">("moto");
  const [drivers, setDrivers] = useState<Driver[] | null>(null);
  const [driversFailed, setDriversFailed] = useState(false);
  const [selected, setSelected] = useState<Driver | null>(null);

  const [pickupNote, setPickupNote] = useState("");
  const [destination, setDestination] = useState("");
  const [destinationPlaces, setDestinationPlaces] = useState<Place[]>([]);
  const [chosenPlace, setChosenPlace] = useState<Place | null>(null);
  const [quote, setQuote] = useState<QuoteRideOutput | null>(null);
  const [quoteFor, setQuoteFor] = useState("");
  const [quoting, setQuoting] = useState(false);
  const [quoteProblem, setQuoteProblem] = useState("");
  const [payment, setPayment] = useState<Payment>("Dinheiro");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");

  const [ride, setRide] = useState<RideRef | null>(null);
  const [rideState, setRideState] = useState<GetRideOutput | null>(null);
  const [busy, setBusy] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [confirmingSos, setConfirmingSos] = useState(false);

  const profile = useAsync(async () => (signedIn ? (await getPassengerProfile()).passenger : null), [signedIn]);
  const reloadProfile = profile.reload;
  useFocusEffect(
    useCallback(() => {
      // Coming back from the registration screen shows the new state at once.
      void reloadProfile();
    }, [reloadProfile]),
  );

  // A request left open before the app closed is picked up again.
  useEffect(() => {
    AsyncStorage.getItem(RIDE_KEY)
      .then((raw) => {
        if (raw) setRide(JSON.parse(raw) as RideRef);
      })
      .catch(() => undefined);
  }, []);

  const forgetRide = useCallback(() => {
    AsyncStorage.removeItem(RIDE_KEY).catch(() => undefined);
    setRide(null);
    setRideState(null);
    setSelected(null);
    setDestination("");
    setChosenPlace(null);
    setQuote(null);
    setRating(5);
    setComment("");
    setConfirmingSos(false);
  }, []);

  // Nearby drivers, refreshed while the list is on screen.
  const pickupLat = pickup?.lat;
  const pickupLng = pickup?.lng;
  useEffect(() => {
    if (pickupLat === undefined || pickupLng === undefined || selected || ride) return;
    let cancelled = false;
    const load = async () => {
      try {
        const result = await listNearbyDrivers({ lat: pickupLat, lng: pickupLng });
        if (cancelled) return;
        setDrivers(result.drivers);
        setDriversFailed(false);
      } catch {
        if (!cancelled) setDriversFailed(true);
      }
    };
    void load();
    const timer = setInterval(load, 20000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [pickupLat, pickupLng, selected, ride]);

  // The request's state, while one is open.
  const requestId = ride?.requestId;
  const token = ride?.token;
  const lastStatus = useRef("");
  const refreshRide = useCallback(async () => {
    if (!requestId || !token) return;
    try {
      const state = await getRide({ requestId, token });
      setRideState(state);
      if (state.status !== lastStatus.current) {
        if (lastStatus.current) success();
        lastStatus.current = state.status;
      }
    } catch {
      // The next poll tries again; the last known state stays on screen.
    }
  }, [requestId, token]);
  useEffect(() => {
    if (!requestId) return;
    lastStatus.current = "";
    void refreshRide();
    const timer = setInterval(refreshRide, 4000);
    return () => clearInterval(timer);
  }, [requestId, refreshRide]);

  // Place suggestions for a typed pickup or destination.
  const usePlaceSearch = (text: string, active: boolean, apply: (places: Place[]) => void) => {
    useEffect(() => {
      const query = text.trim();
      if (!active || query.length < 2) {
        apply([]);
        return;
      }
      let cancelled = false;
      const timer = setTimeout(async () => {
        try {
          const result = await searchRidePlaces({ query });
          if (!cancelled) apply(result.places);
        } catch {
          if (!cancelled) apply([]);
        }
      }, 450);
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [text, active]);
  };
  usePlaceSearch(pickupQuery, signedIn && !pickup, setPickupPlaces);
  usePlaceSearch(destination, signedIn && Boolean(selected) && !ride && chosenPlace?.label !== destination, setDestinationPlaces);

  // The fare, once the destination is known.
  const selectedId = selected?.id;
  useEffect(() => {
    const text = destination.trim();
    if (!selectedId || ride || pickupLat === undefined || pickupLng === undefined || text.length < 2) {
      setQuote(null);
      setQuoteFor("");
      setQuoteProblem("");
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setQuoting(true);
      setQuoteProblem("");
      try {
        const result = await quoteRide({
          pickupLat,
          pickupLng,
          destinationDescription: text,
          vehicleType,
          ...(chosenPlace && chosenPlace.label === text
            ? { destinationLat: chosenPlace.lat, destinationLng: chosenPlace.lng, resolvedDestination: chosenPlace.label.slice(0, 240) }
            : {}),
        });
        if (cancelled) return;
        setQuote(result);
        setQuoteFor(text);
      } catch (error) {
        if (cancelled) return;
        setQuote(null);
        setQuoteFor("");
        setQuoteProblem(failureMessage(error, "Não foi possível calcular o preço. Tente novamente."));
      } finally {
        if (!cancelled) setQuoting(false);
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [destination, chosenPlace, selectedId, ride, pickupLat, pickupLng, vehicleType]);

  const locate = async () => {
    setLocating(true);
    setLocationProblem("");
    const result = await currentPosition();
    setLocating(false);
    if (!result.ok) return setLocationProblem(result.reason);
    setPickup({ lat: result.position.lat, lng: result.position.lng, label: "A minha localização actual" });
    if (result.position.accuracy !== null && result.position.accuracy > 100) {
      setLocationProblem(`Localização obtida com precisão de cerca de ${Math.round(result.position.accuracy)} metros. Num local aberto fica mais exacta.`);
    }
  };

  const chooseDriver = (driver: Driver) => {
    setSelected(driver);
    setProblem("");
    const accepted = driver.acceptedPaymentMethods.filter((method): method is Payment => (PAYMENTS as readonly string[]).includes(method));
    setPayment(accepted.includes(payment) ? payment : (accepted[0] ?? "Dinheiro"));
  };

  const requestRide = async () => {
    if (!selected || !pickup || !quote || quoteFor !== destination.trim()) return;
    setSending(true);
    setProblem("");
    try {
      const result = await createRide({
        driverId: selected.id,
        pickupLat: pickup.lat,
        pickupLng: pickup.lng,
        pickupDescription: [pickupNote.trim(), pickup.label === "A minha localização actual" ? "" : pickup.label].filter(Boolean).join(" — ").slice(0, 240),
        destinationDescription: destination.trim(),
        priceMode: quote.priceMode === "driver_proposal" ? "driver_proposal" : "automatic",
        paymentMethod: payment,
        ...(quote.destinationLat !== null && quote.destinationLng !== null ? { destinationLat: quote.destinationLat, destinationLng: quote.destinationLng } : {}),
      });
      const ref = { requestId: result.requestId, token: result.token };
      await AsyncStorage.setItem(RIDE_KEY, JSON.stringify(ref)).catch(() => undefined);
      setRide(ref);
      success();
    } catch (error) {
      setProblem(failureMessage(error, "Não foi possível pedir a viagem. Verifique a ligação e tente novamente."));
    } finally {
      setSending(false);
    }
  };

  const act = async (work: () => Promise<void>, fallback: string) => {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      toast.show({ message: failureMessage(error, fallback), duration: 6000 });
    } finally {
      setBusy(false);
      void refreshRide();
    }
  };

  const status = rideState?.status ?? "";
  const stars = [1, 2, 3, 4, 5];

  let body: React.ReactNode;
  if (ride) {
    const driver = rideState?.driver ?? null;
    body = !rideState ? (
      <RowsSkeleton rows={2} />
    ) : (
      <View className="gap-inset">
        <Card>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" className="text-[22px] font-bold text-foreground">
            {rideStatusLabel(status)}
          </Text>
          <Text className="text-[15px] leading-5 text-muted-foreground">Destino: {rideState.destination}</Text>
          {rideState.fareKz !== null ? (
            <Text className="text-[22px] font-bold text-primary" style={{ fontVariant: ["tabular-nums"] }}>
              {kz(rideState.fareKz)}
            </Text>
          ) : null}
          {status === "aguarda_proposta" ? (
            <Text className="text-[15px] leading-5 text-muted-foreground">
              O destino não apareceu no mapa. O motorista recebe o pedido e indica o preço.
            </Text>
          ) : null}
          {status === "proposta_enviada" && rideState.proposedFareKz !== null ? (
            <View className="gap-item">
              <Text className="text-[17px] text-foreground">
                Preço proposto: <Text className="font-bold text-primary">{kz(rideState.proposedFareKz)}</Text>
              </Text>
              <Button
                disabled={busy}
                onPress={() =>
                  act(async () => {
                    await respondRideProposal({ ...ride, accept: true });
                  }, "Não foi possível responder à proposta.")
                }
              >
                Aceitar preço
              </Button>
              <Button
                variant="tinted"
                disabled={busy}
                onPress={() =>
                  act(async () => {
                    await respondRideProposal({ ...ride, accept: false });
                  }, "Não foi possível responder à proposta.")
                }
              >
                Recusar
              </Button>
            </View>
          ) : null}
        </Card>

        {driver ? (
          <Card>
            <Text className="text-[13px] font-semibold text-muted-foreground">Motorista</Text>
            <View className="flex-row items-center gap-item">
              {driver.photoUrl ? (
                <Image source={{ uri: driver.photoUrl }} style={{ width: 56, height: 56, borderRadius: 28 }} contentFit="cover" accessibilityLabel="" />
              ) : null}
              <View className="flex-1 gap-inline">
                <Text className="text-[17px] font-semibold text-foreground">{driver.fullName}</Text>
                <Text className="text-[13px] text-muted-foreground">{driver.vehicleText || "Veículo sem identificação indicada"}</Text>
              </View>
            </View>
            {driver.phone && ACTIVE_RIDE.includes(status) ? (
              <Button variant="tinted" onPress={() => void Linking.openURL(`tel:${driver.phone.replace(/\s/g, "")}`)}>
                {`Ligar ao motorista (${driver.phone})`}
              </Button>
            ) : null}
          </Card>
        ) : null}

        {rideState.events.length > 0 ? (
          <Card>
            <Text className="text-[13px] font-semibold text-muted-foreground">Percurso do pedido</Text>
            {rideState.events.map((event, index) => (
              <Text key={index} className="text-[15px] leading-5 text-foreground">
                {event.label || rideStatusLabel(event.status)}
              </Text>
            ))}
          </Card>
        ) : null}

        {status === "pendente" ? (
          <Button
            variant="tinted"
            disabled={busy}
            onPress={() =>
              act(async () => {
                await cancelRide(ride);
                forgetRide();
                toast.show({ message: "Pedido cancelado" });
              }, "Não foi possível cancelar o pedido.")
            }
          >
            Cancelar pedido
          </Button>
        ) : null}

        {ACTIVE_RIDE.includes(status) ? (
          confirmingSos ? (
            <Card>
              <Text className="text-[17px] font-semibold text-foreground">Enviar alerta SOS?</Text>
              <Text className="text-[15px] leading-5 text-muted-foreground">
                A administração do Bazar do Bié recebe o alerta com os dados desta viagem e a sua localização, se estiver autorizada.
              </Text>
              <Pressable
                accessibilityRole="button"
                disabled={busy}
                onPress={() =>
                  act(async () => {
                    const where = await currentPosition();
                    await sendRideEmergency({
                      requestId: ride.requestId,
                      ...(where.ok ? { latitude: where.position.lat, longitude: where.position.lng } : {}),
                    });
                    setConfirmingSos(false);
                    toast.show({ message: "Alerta SOS registado. A administração foi avisada.", duration: 8000 });
                  }, "Não foi possível registar o alerta SOS.")
                }
                className="min-h-[52px] items-center justify-center rounded-control bg-destructive px-4 active:opacity-80"
              >
                <Text className="font-semibold text-destructive-foreground">{busy ? "A enviar…" : "Enviar SOS agora"}</Text>
              </Pressable>
              <Button variant="ghost" onPress={() => setConfirmingSos(false)}>
                Cancelar
              </Button>
            </Card>
          ) : (
            <Pressable
              accessibilityRole="button"
              onPress={() => setConfirmingSos(true)}
              className="min-h-[52px] flex-row items-center justify-center gap-stack rounded-control bg-destructive px-4 active:opacity-80"
            >
              <SymbolView {...symbolProps("exclamationmark.triangle")} tintColor={c.destructiveForeground} size={20} />
              <Text className="font-semibold text-destructive-foreground">SOS — pedir ajuda</Text>
            </Pressable>
          )
        ) : null}

        {status === "concluida" && !rideState.reviewSubmitted ? (
          <Card>
            <Text className="text-[17px] font-semibold text-foreground">Avaliar o motorista</Text>
            <View className="flex-row" accessibilityRole="adjustable" accessibilityLabel={`Avaliação: ${rating} de 5`}>
              {stars.map((value) => (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  accessibilityLabel={`${value} de 5`}
                  onPress={() => setRating(value)}
                  className="min-h-[44px] min-w-[44px] items-center justify-center"
                >
                  <SymbolView {...symbolProps(value <= rating ? "star.fill" : "star", { android: "star" })} tintColor={value <= rating ? c.primary : c.mutedForeground} size={28} />
                </Pressable>
              ))}
            </View>
            <Input value={comment} onChangeText={setComment} placeholder="Comentário (opcional)" multiline maxLength={500} accessibilityLabel="Comentário" />
            <Button
              disabled={busy}
              onPress={() =>
                act(async () => {
                  await reviewRide({ ...ride, rating, comment: comment.trim() });
                  toast.show({ message: "Obrigado! A avaliação foi guardada." });
                }, "Não foi possível guardar a avaliação.")
              }
            >
              Enviar avaliação
            </Button>
          </Card>
        ) : null}

        {status === "concluida" || ENDED_RIDE.includes(status) ? <Button onPress={forgetRide}>Pedir outra viagem</Button> : null}
        {WAITING_RIDE.includes(status) && status !== "pendente" ? null : null}
      </View>
    );
  } else if (selected && pickup) {
    const ready = Boolean(quote) && quoteFor === destination.trim() && !quoting;
    const biStatus = profile.data?.biStatus ?? "";
    body = (
      <View className="gap-inset">
        <Card>
          <View className="flex-row items-center gap-item">
            <View className="flex-1 gap-inline">
              <Text className="text-[13px] font-semibold text-muted-foreground">Motorista escolhido</Text>
              <Text className="text-[17px] font-semibold text-foreground">{selected.fullName}</Text>
              <Text className="text-[13px] text-muted-foreground">
                {selected.vehicleText || "Veículo sem identificação indicada"} · a {selected.distanceKm} km
              </Text>
            </View>
            <Button variant="ghost" onPress={() => setSelected(null)}>
              Trocar
            </Button>
          </View>
        </Card>

        {!signedIn ? (
          <Card>
            <Text className="text-[17px] leading-6 text-foreground">Para pedir a viagem é preciso entrar na sua conta.</Text>
            <Button onPress={() => router.push("/entrar")}>Entrar ou criar conta</Button>
          </Card>
        ) : profile.data === null && !profile.loading ? (
          <Card>
            <Text className="text-[17px] leading-6 text-foreground">Crie primeiro o seu cadastro de passageiro. A administração verifica o BI antes da primeira viagem.</Text>
            <Button onPress={() => router.push("/passageiro")}>Criar cadastro de passageiro</Button>
          </Card>
        ) : biStatus && biStatus !== "verificado" ? (
          <Card>
            <Text className="text-[17px] leading-6 text-foreground">{biStatusLabels[biStatus] ?? "O seu BI ainda não foi verificado."}</Text>
            <Text className="text-[15px] leading-5 text-muted-foreground">Só é possível pedir viagens depois da verificação.</Text>
            <Button variant="tinted" onPress={() => router.push("/passageiro")}>
              Ver o meu cadastro
            </Button>
          </Card>
        ) : null}

        <Field label="Ponto de referência da recolha" hint="Ex.: junto à farmácia, portão azul. Ajuda o motorista a encontrá-lo.">
          <Input value={pickupNote} onChangeText={setPickupNote} placeholder="Onde o motorista o deve encontrar" maxLength={200} />
        </Field>

        <Field label="Destino" hint="Escreva o bairro ou local e escolha uma sugestão, se aparecer.">
          <Input
            value={destination}
            onChangeText={(text) => {
              setDestination(text);
              setChosenPlace(null);
            }}
            placeholder="Para onde vai?"
            maxLength={200}
            autoCorrect={false}
          />
          {destinationPlaces.map((place) => (
            <Pressable
              key={`${place.lat},${place.lng}`}
              accessibilityRole="button"
              onPress={() => {
                const label = place.label.slice(0, 200);
                setChosenPlace({ ...place, label });
                setDestination(label);
                setDestinationPlaces([]);
              }}
              className="min-h-[44px] flex-row items-center gap-stack rounded-control px-stack active:bg-secondary"
            >
              <SymbolView {...symbolProps("mappin")} tintColor={c.primary} size={18} />
              <Text className="flex-1 text-[15px] leading-5 text-foreground">{place.label}</Text>
            </Pressable>
          ))}
        </Field>

        {quoting ? <Text className="text-[15px] text-muted-foreground">A calcular o preço…</Text> : null}
        {quoteProblem ? <Text className="text-[15px] text-destructive">{quoteProblem}</Text> : null}
        {ready && quote ? (
          <Card>
            {quote.fareKz !== null ? (
              <>
                <Text className="text-[13px] font-semibold text-muted-foreground">Preço da viagem</Text>
                <Text className="text-[28px] font-bold text-primary" style={{ fontVariant: ["tabular-nums"] }}>
                  {kz(quote.fareKz)}
                </Text>
                <Text className="text-[13px] leading-5 text-muted-foreground">
                  {quote.distanceKm !== null ? `${quote.distanceKm} km (${quote.distanceSource}) · ` : ""}
                  {quote.rateText}
                </Text>
              </>
            ) : (
              <Text className="text-[15px] leading-5 text-foreground">
                Este destino não apareceu no mapa. {quote.rateText}; pode aceitar ou recusar o preço antes da viagem.
              </Text>
            )}
          </Card>
        ) : null}

        <Field label="Forma de pagamento">
          <View className="flex-row flex-wrap gap-stack">
            {PAYMENTS.filter((method) => selected.acceptedPaymentMethods.includes(method)).map((method) => (
              <Chip key={method} label={method} selected={payment === method} onPress={() => setPayment(method)} />
            ))}
          </View>
        </Field>

        {problem ? <Text className="text-[15px] text-destructive">{problem}</Text> : null}
        <Button className="min-h-[52px]" disabled={!ready || sending || !signedIn} onPress={requestRide} style={{ opacity: !ready || sending || !signedIn ? 0.5 : 1 }}>
          {sending ? "A enviar o pedido…" : "Pedir viagem"}
        </Button>
      </View>
    );
  } else if (pickup) {
    body = (
      <View className="gap-inset">
        <Card>
          <View className="flex-row items-center gap-item">
            <SymbolView {...symbolProps("location")} tintColor={c.primary} size={22} />
            <View className="flex-1">
              <Text className="text-[13px] font-semibold text-muted-foreground">Recolha</Text>
              <Text className="text-[15px] leading-5 text-foreground">{pickup.label}</Text>
            </View>
            <Button
              variant="ghost"
              onPress={() => {
                setPickup(null);
                setDrivers(null);
                setPickupQuery("");
              }}
            >
              Alterar
            </Button>
          </View>
          {locationProblem ? <Text className="text-[13px] leading-5 text-muted-foreground">{locationProblem}</Text> : null}
        </Card>
        <View className="flex-row gap-stack">
          <Chip label="Moto" selected={vehicleType === "moto"} onPress={() => setVehicleType("moto")} />
          <Chip label="Carro" selected={vehicleType === "carro"} onPress={() => setVehicleType("carro")} />
        </View>
        <Text accessibilityRole="header" className="text-[22px] font-bold text-foreground">
          Motoristas perto de si
        </Text>
      </View>
    );
  } else {
    body = (
      <View className="gap-inset">
        <Text className="text-[17px] leading-6 text-foreground">
          Encontre mototaxistas e motoristas verificados perto de si e peça uma viagem com preço calculado antes de partir.
        </Text>
        <Button className="min-h-[52px]" disabled={locating} onPress={locate}>
          {locating ? "A obter a localização…" : "Usar a minha localização"}
        </Button>
        {locationProblem ? <Text className="text-[15px] leading-5 text-destructive">{locationProblem}</Text> : null}
        <Field
          label="Ou indique o local de recolha"
          hint={signedIn ? "Escreva o bairro ou um local conhecido e escolha uma sugestão." : "Entre na sua conta para procurar um local por escrito."}
        >
          <Input value={pickupQuery} onChangeText={setPickupQuery} placeholder="Ex.: Mercado do Chissindo, Kuito" editable={signedIn} autoCorrect={false} />
          {pickupPlaces.map((place) => (
            <Pressable
              key={`${place.lat},${place.lng}`}
              accessibilityRole="button"
              onPress={() => {
                setPickup({ lat: place.lat, lng: place.lng, label: place.label.slice(0, 200) });
                setPickupPlaces([]);
                setLocationProblem("");
              }}
              className="min-h-[44px] flex-row items-center gap-stack rounded-control px-stack active:bg-secondary"
            >
              <SymbolView {...symbolProps("mappin")} tintColor={c.primary} size={18} />
              <Text className="flex-1 text-[15px] leading-5 text-foreground">{place.label}</Text>
            </Pressable>
          ))}
        </Field>
        {!signedIn && !sessionLoading ? (
          <Button variant="tinted" onPress={() => router.push("/entrar")}>
            Entrar ou criar conta
          </Button>
        ) : null}
        <Button variant="ghost" onPress={() => router.push("/cartoes")}>
          Ver os meus Cartões Seguro
        </Button>
      </View>
    );
  }

  const listing = Boolean(pickup) && !selected && !ride;
  const visibleDrivers = listing ? (drivers ?? []).filter((driver) => driver.vehicleType === vehicleType) : [];
  const empty = !listing ? undefined : driversFailed && drivers === null ? (
    <LoadFailed message="Não foi possível carregar os motoristas." onRetry={() => setPickup((current) => (current ? { ...current } : current))} />
  ) : drivers === null ? (
    <RowsSkeleton rows={3} />
  ) : (
    <View className="items-center gap-stack py-group">
      <Text className="text-center text-[17px] font-semibold text-foreground">
        Nenhum {vehicleType === "carro" ? "carro" : "mototaxista"} disponível por perto
      </Text>
      <Text className="text-center text-[15px] leading-5 text-muted-foreground">
        A lista actualiza-se sozinha. Só aparecem motoristas aprovados, disponíveis e a menos de 15 km.
      </Text>
    </View>
  );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <FlatList
        data={visibleDrivers}
        keyExtractor={(driver) => driver.id}
        renderItem={({ item }) => <DriverRow driver={item} onPress={() => chooseDriver(item)} />}
        ListHeaderComponent={
          <View className="gap-inset">
            <Text accessibilityRole="header" className="text-[34px] font-bold leading-10 text-foreground">
              Bazar Seguro
            </Text>
            {body}
          </View>
        }
        ListEmptyComponent={empty}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{
          width: "100%",
          maxWidth: READABLE_WIDTH,
          alignSelf: "center",
          paddingHorizontal: space.inset,
          paddingTop: pad.top + space.inset,
          paddingBottom: pad.bottom + space.group,
          gap: space.item,
        }}
      />
    </KeyboardAvoidingView>
  );
}
