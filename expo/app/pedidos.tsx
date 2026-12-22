import { router } from "expo-router";
import { useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SegmentedControl } from "@/components/native";
import { LoadFailed, RowsSkeleton } from "@/components/shop/States";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { listMyOrders, listMyServiceRequests } from "@/lib/api.gen";
import { kz, shortDate } from "@/lib/format";
import { orderStatusLabel, serviceStatusLabel } from "@/lib/labels";
import { READABLE_WIDTH } from "@/lib/layout";
import { useSession } from "@/lib/supabase-auth";
import { hairline, space, useThemeColors } from "@/lib/theme";
import { useAsync } from "@/lib/use-async";

type Row = { id: string; title: string; detail: string; status: string; amount: string | null };

export default function OrdersScreen() {
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const { session, loading: sessionLoading } = useSession();
  const [kind, setKind] = useState<"orders" | "services">("orders");
  const signedIn = Boolean(session);

  const orders = useAsync(async () => (signedIn ? (await listMyOrders()).orders : []), [signedIn]);
  const services = useAsync(async () => (signedIn ? (await listMyServiceRequests()).requests : []), [signedIn]);
  const active = kind === "orders" ? orders : services;

  const rows: Row[] =
    kind === "orders"
      ? (orders.data ?? []).map((order) => ({
          id: order.id,
          title: `${order.quantity} × ${order.productName}${order.optionLabel ? ` (${order.optionLabel})` : ""}`,
          detail: `${shortDate(order.createdAt)}${order.trackingCode ? ` · ${order.trackingCode}` : ""}`,
          status: orderStatusLabel(order.status),
          amount: kz(order.unitPrice * order.quantity + order.deliveryFee),
        }))
      : (services.data ?? []).map((request) => ({
          id: request.id,
          title: request.serviceTitle,
          detail: `${shortDate(request.createdAt)} · ${request.requestCode}`,
          status: serviceStatusLabel(request.status),
          amount: request.quote !== null ? kz(request.quote) : null,
        }));

  const header = (
    <View className="pb-stack">
      <SegmentedControl
        options={[
          { label: "Encomendas", value: "orders" },
          { label: "Serviços", value: "services" },
        ]}
        value={kind}
        onChange={setKind}
      />
    </View>
  );

  const empty =
    !signedIn && !sessionLoading ? (
      <View className="items-center gap-item py-pause">
        <Text className="text-center text-[17px] text-foreground">Entre na sua conta para ver os seus pedidos.</Text>
        <Button onPress={() => router.push("/entrar")}>Entrar</Button>
      </View>
    ) : active.loading && !active.data ? (
      <RowsSkeleton />
    ) : active.failed ? (
      <LoadFailed message="Não foi possível carregar os seus pedidos." onRetry={active.reload} />
    ) : (
      <View className="items-center gap-item py-pause">
        <Text className="text-center text-[17px] text-foreground">
          {kind === "orders" ? "As encomendas que fizer no aplicativo aparecem aqui." : "Os pedidos de serviço que enviar aparecem aqui."}
        </Text>
        <Button variant="tinted" onPress={() => router.replace(kind === "orders" ? "/" : "/servicos")}>
          {kind === "orders" ? "Ver produtos" : "Ver serviços"}
        </Button>
      </View>
    );

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: c.background }}
      data={active.failed && !active.data ? [] : rows}
      keyExtractor={(row) => row.id}
      contentInsetAdjustmentBehavior="automatic"
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      refreshControl={<RefreshControl refreshing={active.loading && Boolean(active.data)} onRefresh={active.reload} tintColor={c.primary} />}
      ItemSeparatorComponent={() => <View style={{ height: hairline, backgroundColor: c.border }} />}
      contentContainerStyle={{
        width: "100%",
        maxWidth: READABLE_WIDTH,
        alignSelf: "center",
        padding: space.inset,
        paddingBottom: insets.bottom + space.group,
      }}
      renderItem={({ item }) => (
        <View className="gap-inline py-item">
          <View className="flex-row items-baseline justify-between gap-item">
            <Text className="flex-1 text-[17px] font-semibold text-foreground" numberOfLines={2}>
              {item.title}
            </Text>
            {item.amount ? (
              <Text className="text-[17px] font-bold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>
                {item.amount}
              </Text>
            ) : null}
          </View>
          <Text className="text-[15px] font-semibold text-primary">{item.status}</Text>
          <Text className="text-[13px] text-muted-foreground" selectable>
            {item.detail}
          </Text>
        </View>
      )}
    />
  );
}
