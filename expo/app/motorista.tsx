import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";

import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { failureMessage } from "@/lib/errors";
import { kz, shortDate } from "@/lib/format";
import { useSession } from "@/lib/supabase-auth";
import { useTabInsets } from "@/lib/tab-insets";
import { space, useThemeColors } from "@/lib/theme";
import {
  advanceDriverRide,
  getDriverEarnings,
  getDriverProfile,
  listDriverHistory,
  listDriverRequests,
  listConversations,
  proposeDriverFare,
  respondDriverRequest,
  setDriverAvailable,
  type GetDriverEarningsOutput,
  type GetDriverProfileOutput,
  type ListDriverHistoryOutput,
  type ListDriverRequestsOutput,
} from "@/lib/api.gen";

type Section = "requests" | "history" | "payments" | "profile";
type Request = ListDriverRequestsOutput["requests"][number];
type Driver = NonNullable<GetDriverProfileOutput["driver"]>;

function Card({ children }: { children: React.ReactNode }) {
  return <View className="gap-item rounded-card border border-border bg-card p-inset">{children}</View>;
}

function SectionButton({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" className={selected ? "rounded-full bg-primary px-4 py-2" : "rounded-full bg-secondary px-4 py-2"}>
      <Text className={selected ? "font-semibold text-primary-foreground" : "font-semibold text-foreground"}>{label}</Text>
    </Pressable>
  );
}

function nextStep(status: string): { value: "a_caminho" | "chegou_passageiro" | "em_viagem" | "concluida"; label: string } | null {
  if (status === "aceite" || status === "aceito" || status === "aceite_motorista") return { value: "a_caminho", label: "A caminho do passageiro" };
  if (status === "a_caminho") return { value: "chegou_passageiro", label: "Cheguei ao passageiro" };
  if (status === "chegou_passageiro") return { value: "em_viagem", label: "Iniciar viagem" };
  if (status === "em_viagem") return { value: "concluida", label: "Concluir viagem" };
  return null;
}

export default function DriverDashboardScreen() {
  const c = useThemeColors();
  const pad = useTabInsets();
  const { session, loading: sessionLoading } = useSession();
  const [section, setSection] = useState<Section>("requests");
  const [profile, setProfile] = useState<Driver | null>(null);
  const [requests, setRequests] = useState<Request[]>([]);
  const [earnings, setEarnings] = useState<GetDriverEarningsOutput | null>(null);
  const [history, setHistory] = useState<ListDriverHistoryOutput["rides"]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyPage, setHistoryPage] = useState(0);
  const [fareDrafts, setFareDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    if (!session) return;
    setProblem("");
    try {
      const [p, r, e, h, inbox] = await Promise.all([
        getDriverProfile(),
        listDriverRequests(),
        getDriverEarnings(),
        listDriverHistory({ page: historyPage, status: "todas" }),
        listConversations(),
      ]);
      setProfile(p.driver);
      setRequests(r.requests);
      setEarnings(e);
      setHistory(h.rides);
      setHistoryTotal(h.total);
      setUnread(inbox.conversations.reduce((sum, item) => sum + item.unread, 0));
    } catch (error) {
      setProblem(failureMessage(error, "Não foi possível carregar o painel. Verifique a ligação e tente novamente."));
    }
  }, [session, historyPage]);

  useEffect(() => {
    if (!sessionLoading && !session) router.replace({ pathname: "/entrar", params: { next: "motorista" } });
  }, [session, sessionLoading]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 7000);
    return () => clearInterval(timer);
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const runAction = async (key: string, action: () => Promise<unknown>) => {
    setBusy(key);
    setProblem("");
    try {
      await action();
      await load();
    } catch (error) {
      setProblem(failureMessage(error, "Não foi possível concluir esta operação."));
    } finally {
      setBusy(null);
    }
  };

  const toggleAvailability = () => {
    if (!profile) return;
    void runAction("availability", async () => {
      const result = await setDriverAvailable({ available: !profile.isAvailable });
      setProfile((current) => current ? { ...current, isAvailable: result.available } : current);
    });
  };

  const respond = (request: Request, accept: boolean) =>
    void runAction(request.id, () => respondDriverRequest({ requestId: request.id, accept }));

  const advance = (request: Request) => {
    const step = nextStep(request.status);
    if (!step) return;
    void runAction(request.id, () => advanceDriverRide({ requestId: request.id, nextStatus: step.value }));
  };

  const proposeFare = (request: Request) => {
    const fareKz = Number(fareDrafts[request.id]);
    if (!Number.isInteger(fareKz) || fareKz < 100) {
      setProblem("Indique uma proposta de preço válida, a partir de 100 Kz.");
      return;
    }
    void runAction(request.id, () => proposeDriverFare({ requestId: request.id, fareKz }));
  };

  if (sessionLoading || (!session && !problem)) {
    return <View className="flex-1 items-center justify-center bg-background"><Text className="text-muted-foreground">A carregar painel…</Text></View>;
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.primary} />}
      contentContainerStyle={{ width: "100%", maxWidth: 720, alignSelf: "center", padding: space.inset, paddingTop: pad.top + space.inset, paddingBottom: pad.bottom + space.group, gap: space.inset }}
    >
      <View className="gap-inline">
        <Text className="text-[13px] font-bold uppercase text-primary">Bazar Seguro</Text>
        <Text accessibilityRole="header" className="text-[30px] font-bold text-foreground">Painel do motorista</Text>
        <Text className="text-[15px] text-muted-foreground">{profile?.fullName ?? "Área de trabalho do motorista"}</Text>
      </View>

      {problem ? <Card><Text className="text-[14px] text-destructive">{problem}</Text><Button variant="tinted" onPress={() => void load()}>Tentar novamente</Button></Card> : null}

      {!profile ? (
        <Card>
          <Text className="text-[18px] font-semibold text-foreground">Perfil de motorista não encontrado</Text>
          <Text className="text-[15px] leading-5 text-muted-foreground">A conta ainda não tem um registo de motorista associado. Faça o cadastro no Bazar Seguro ou contacte a administração.</Text>
          <Button onPress={() => router.replace("/passageiro")}>Abrir Bazar Seguro</Button>
        </Card>
      ) : (
        <>
          <Card>
            <View className="flex-row items-center justify-between gap-item">
              <View className="flex-1 gap-inline">
                <Text className="text-[18px] font-bold text-foreground">{profile.isAvailable ? "Está disponível" : "Está indisponível"}</Text>
                <Text className="text-[13px] text-muted-foreground">{profile.approvalStatus === "aprovado" ? "Estado de aprovação: aprovado" : "Estado: " + profile.approvalStatus}</Text>
              </View>
              <View className={profile.isAvailable ? "rounded-full bg-green-100 px-3 py-1" : "rounded-full bg-secondary px-3 py-1"}>
                <Text className={profile.isAvailable ? "text-[12px] font-bold text-green-800" : "text-[12px] font-bold text-muted-foreground"}>{profile.isAvailable ? "ONLINE" : "OFFLINE"}</Text>
              </View>
            </View>
            <Button variant={profile.isAvailable ? "tinted" : "default"} disabled={busy === "availability" || profile.approvalStatus !== "aprovado"} onPress={toggleAvailability}>
              {busy === "availability" ? "A actualizar…" : profile.isAvailable ? "Ficar indisponível" : "Ficar disponível"}
            </Button>
            {profile.approvalStatus !== "aprovado" ? <Text className="text-[13px] text-muted-foreground">A disponibilidade só pode ser activada depois da aprovação administrativa.</Text> : null}
          </Card>

          <View className="flex-row flex-wrap gap-2">
            <SectionButton label="Pedidos" selected={section === "requests"} onPress={() => setSection("requests")} />
            <SectionButton label="Viagens" selected={section === "history"} onPress={() => setSection("history")} />
            <SectionButton label="Pagamentos" selected={section === "payments"} onPress={() => setSection("payments")} />
            <SectionButton label="Perfil" selected={section === "profile"} onPress={() => setSection("profile")} />
          </View>

          {section === "requests" ? (
            <View className="gap-item">
              <View className="flex-row items-center justify-between">
                <Text className="text-[20px] font-bold text-foreground">Pedidos de viagem</Text>
                <View className="rounded-full bg-primary/15 px-3 py-1"><Text className="font-bold text-primary">{requests.filter((r) => ["pendente", "aguarda_resposta", "aguarda_motorista", "proposta_enviada", "aguarda_proposta"].includes(r.status)).length}</Text></View>
              </View>
              {requests.length === 0 ? <Card><Text className="text-[15px] text-muted-foreground">Não existem pedidos de viagem neste momento. O painel actualiza automaticamente.</Text></Card> : requests.map((request) => {
                const step = nextStep(request.status);
                const waiting = ["pendente", "aguarda_resposta", "aguarda_motorista", "aguarda_proposta"].includes(request.status);
                return (
                  <Card key={request.id}>
                    <View className="flex-row items-start justify-between gap-item">
                      <View className="flex-1 gap-inline">
                        <Text className="text-[17px] font-bold text-foreground">{request.passengerName}</Text>
                        <Text className="text-[13px] text-muted-foreground">{request.passengerPhone}</Text>
                      </View>
                      <Text className="text-[13px] font-semibold text-primary">{request.status.replaceAll("_", " ")}</Text>
                    </View>
                    <Text className="text-[14px] text-foreground">Origem: {request.pickupDescription}</Text>
                    <Text className="text-[14px] text-foreground">Destino: {request.destinationDescription}</Text>
                    <Text className="text-[14px] font-semibold text-foreground">Preço: {request.proposedFareKz ?? request.fareKz ? kz(request.proposedFareKz ?? request.fareKz ?? 0) : "A combinar"}</Text>
                    <Text className="text-[13px] text-muted-foreground">Pagamento: {request.paymentMethod}</Text>
                    {waiting && request.priceMode === "driver_proposal" && request.proposedFareKz === null ? (
                      <View className="flex-row gap-2">
                        <Input className="flex-1" value={fareDrafts[request.id] ?? ""} onChangeText={(value) => setFareDrafts((old) => ({ ...old, [request.id]: value }))} placeholder="Proposta em Kz" keyboardType="numeric" />
                        <Button onPress={() => proposeFare(request)} disabled={busy === request.id}>Enviar</Button>
                      </View>
                    ) : null}
                    {waiting ? (
                      <View className="flex-row gap-2">
                        <View className="flex-1"><Button onPress={() => respond(request, true)} disabled={busy === request.id}>Aceitar</Button></View>
                        <View className="flex-1"><Button variant="tinted" onPress={() => respond(request, false)} disabled={busy === request.id}>Recusar</Button></View>
                      </View>
                    ) : step ? (
                      <Button onPress={() => advance(request)} disabled={busy === request.id}>{busy === request.id ? "A actualizar…" : step.label}</Button>
                    ) : null}
                  </Card>
                );
              })}
            </View>
          ) : null}

          {section === "history" ? (
            <View className="gap-item">
              <Text className="text-[20px] font-bold text-foreground">Viagens feitas</Text>
              <Text className="text-[13px] text-muted-foreground">{historyTotal} registos · página {historyPage + 1}</Text>
              {history.length === 0 ? <Card><Text className="text-[15px] text-muted-foreground">Ainda não existem viagens no histórico.</Text></Card> : history.map((ride) => (
                <Card key={ride.id}>
                  <Text className="font-semibold text-foreground">{ride.passengerName} · {ride.status.replaceAll("_", " ")}</Text>
                  <Text className="text-[14px] text-muted-foreground">{ride.pickupDescription} → {ride.destinationDescription}</Text>
                  <Text className="text-[14px] text-foreground">{ride.fareKz === null ? "Preço não indicado" : kz(ride.fareKz)} · {shortDate(ride.createdAt)}</Text>
                </Card>
              ))}
              <View className="flex-row gap-2">
                <View className="flex-1"><Button variant="tinted" disabled={historyPage === 0} onPress={() => setHistoryPage((p) => Math.max(0, p - 1))}>Anterior</Button></View>
                <View className="flex-1"><Button variant="tinted" disabled={(historyPage + 1) * 20 >= historyTotal} onPress={() => setHistoryPage((p) => p + 1)}>Seguinte</Button></View>
              </View>
            </View>
          ) : null}

          {section === "payments" ? (
            <View className="gap-item">
              <Text className="text-[20px] font-bold text-foreground">Pagamentos e comissões</Text>
              {earnings ? (
                <>
                  <Card><Text className="text-[13px] text-muted-foreground">Viagens concluídas</Text><Text className="text-[28px] font-bold text-foreground">{earnings.completed}</Text></Card>
                  <Card><Text className="text-[13px] text-muted-foreground">Valor total das viagens</Text><Text className="text-[24px] font-bold text-foreground">{kz(earnings.fareKz)}</Text></Card>
                  <Card><Text className="text-[13px] text-muted-foreground">Comissão total da plataforma</Text><Text className="text-[24px] font-bold text-foreground">{kz(earnings.commissionKz)}</Text></Card>
                  <Card><Text className="text-[13px] text-muted-foreground">Comissão pendente</Text><Text className="text-[24px] font-bold text-foreground">{kz(earnings.pendingCommissionKz)}</Text></Card>
                  <Card><Text className="text-[13px] text-muted-foreground">Em análise: {kz(earnings.reviewCommissionKz)} · Regularizada: {kz(earnings.paidCommissionKz)}</Text></Card>
                </>
              ) : <Card><Text className="text-muted-foreground">A carregar pagamentos…</Text></Card>}
            </View>
          ) : null}

          {section === "profile" ? (
            <Card>
              <Text className="text-[20px] font-bold text-foreground">Meu perfil</Text>
              {([["Nome", profile.fullName], ["Telefone", profile.phone], ["Província", profile.province], ["Município", profile.municipality], ["Veículo", [profile.vehicleMake, profile.vehicleModel, profile.vehicleColor].filter(Boolean).join(" ")], ["Matrícula", profile.vehiclePlate], ["Tipo", profile.vehicleType], ["Avaliação", profile.rating.toFixed(1) + " / 5"], ["Viagens", String(profile.tripsCount)]] as const).map(([label, value]) => (
                <View key={label} className="flex-row justify-between gap-item border-b border-border py-2">
                  <Text className="text-[14px] text-muted-foreground">{label}</Text>
                  <Text className="flex-1 text-right text-[14px] font-semibold text-foreground">{value || "—"}</Text>
                </View>
              ))}
              <Button variant="tinted" onPress={() => router.push("/cartoes")}>Abrir Cartão Seguro</Button>
            </Card>
          ) : null}

          <Card>
            <View className="flex-row items-center justify-between">
              <View className="flex-1 gap-inline">
                <Text className="text-[17px] font-semibold text-foreground">Mensagens</Text>
                <Text className="text-[13px] text-muted-foreground">{unread ? unread + " por ler" : "Conversas com passageiros e clientes"}</Text>
              </View>
              <Button variant="tinted" onPress={() => router.push("/mensagens")}>Abrir</Button>
            </View>
          </Card>
        </>
      )}
    </ScrollView>
  );
}
