import { Image } from "expo-image";
import { router } from "expo-router";
import { SymbolView } from "expo-symbols";
import { Pressable, RefreshControl, SectionList, View } from "react-native";

import { LoadFailed, RowsSkeleton } from "@/components/shop/States";
import { Text } from "@/components/ui/Text";
import { listCompanyServices, type ListCompanyServicesOutput } from "@/lib/api.gen";
import { kz } from "@/lib/format";
import { READABLE_WIDTH } from "@/lib/layout";
import { symbolProps } from "@/lib/symbols";
import { useTabInsets } from "@/lib/tab-insets";
import { hairline, space, useThemeColors } from "@/lib/theme";
import { useAsync } from "@/lib/use-async";

type Service = ListCompanyServicesOutput["services"][number];

function servicePriceLine(service: Service): string {
  const amounts = service.pricingOptions.map((option) => option.amount).filter((amount): amount is number => typeof amount === "number");
  if (!service.priceDisplayEnabled || service.customQuoteRequired || amounts.length === 0) return "Sob orçamento";
  return `Desde ${kz(Math.min(...amounts))}`;
}

export default function ServicesScreen() {
  const c = useThemeColors();
  const pad = useTabInsets();
  const { data, failed, loading, reload } = useAsync(listCompanyServices, []);

  const sections = (data?.categories ?? [])
    .map((category) => ({ title: category.name, data: (data?.services ?? []).filter((service) => service.categoryId === category.id) }))
    .filter((section) => section.data.length > 0);
  const loose = (data?.services ?? []).filter((service) => !sections.some((section) => section.data.includes(service)));
  if (loose.length > 0) sections.push({ title: "Outros serviços", data: loose });

  const header = (
    <View className="gap-inline pb-stack">
      <Text accessibilityRole="header" className="text-[34px] font-bold leading-10 text-foreground">
        Serviços
      </Text>
      <Text className="text-[15px] leading-5 text-muted-foreground">Serviços prestados pelo Bazar do Bié. Escolha um para pedir.</Text>
    </View>
  );

  const empty =
    loading && !data ? (
      <RowsSkeleton />
    ) : failed ? (
      <LoadFailed message="Não foi possível carregar os serviços." onRetry={reload} />
    ) : (
      <Text className="py-pause text-center text-[17px] text-foreground">Ainda não há serviços disponíveis.</Text>
    );

  return (
    <SectionList
      style={{ flex: 1, backgroundColor: c.background }}
      sections={failed && !data ? [] : sections}
      keyExtractor={(service) => service.id}
      contentInsetAdjustmentBehavior="automatic"
      stickySectionHeadersEnabled={false}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      refreshControl={<RefreshControl refreshing={loading && Boolean(data)} onRefresh={reload} tintColor={c.primary} />}
      ItemSeparatorComponent={() => <View style={{ height: hairline, backgroundColor: c.border, marginLeft: 76 }} />}
      contentContainerStyle={{
        width: "100%",
        maxWidth: READABLE_WIDTH,
        alignSelf: "center",
        paddingHorizontal: space.inset,
        paddingTop: pad.top + space.inset,
        paddingBottom: pad.bottom + space.group,
      }}
      renderSectionHeader={({ section }) => (
        <Text accessibilityRole="header" className="pb-stack pt-group text-[22px] font-bold text-foreground">
          {section.title}
        </Text>
      )}
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${item.title}, ${servicePriceLine(item)}`}
          onPress={() => router.push({ pathname: "/servico/[id]", params: { id: item.id } })}
          className="min-h-[64px] flex-row items-center gap-item py-item active:opacity-60"
        >
          <View style={{ width: 64, height: 64, borderRadius: 12, overflow: "hidden", backgroundColor: c.muted, alignItems: "center", justifyContent: "center" }}>
            {item.imageUrl ? (
              <Image source={{ uri: item.imageUrl }} style={{ width: 64, height: 64 }} contentFit="cover" transition={200} />
            ) : (
              <SymbolView {...symbolProps("wrench")} tintColor={c.mutedForeground} size={24} />
            )}
          </View>
          <View className="flex-1 gap-inline">
            <Text className="text-[17px] font-semibold text-foreground" numberOfLines={2}>
              {item.title}
            </Text>
            <Text className="text-[15px] text-primary">{servicePriceLine(item)}</Text>
          </View>
          <SymbolView {...symbolProps("chevron.right")} tintColor={c.mutedForeground} size={16} />
        </Pressable>
      )}
    />
  );
}
