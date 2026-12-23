import { router } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, RefreshControl, ScrollView, View } from "react-native";

import { Chip } from "@/components/shop/Chip";
import { ServicePhoto } from "@/components/shop/ServicePhoto";
import { LoadFailed, RowsSkeleton } from "@/components/shop/States";
import { Text } from "@/components/ui/Text";
import { listCompanyServices } from "@/lib/api.gen";
import { READABLE_WIDTH } from "@/lib/layout";
import { servicePriceLabel } from "@/lib/service-price";
import { useTabInsets } from "@/lib/tab-insets";
import { space, useThemeColors } from "@/lib/theme";
import { useAsync } from "@/lib/use-async";

export default function ServicesScreen() {
  const c = useThemeColors();
  const pad = useTabInsets();
  const { data, failed, loading, reload } = useAsync(listCompanyServices, []);
  const [category, setCategory] = useState("todas");

  const categories = data?.categories ?? [];
  const visible = (data?.services ?? []).filter((service) => category === "todas" || service.categoryId === category);

  const header = (
    <View className="gap-stack pb-inset">
      <Text className="text-[13px] font-bold uppercase text-primary">Catálogo de serviços</Text>
      <Text accessibilityRole="header" className="text-[28px] font-bold leading-9 text-foreground">
        O que precisa de resolver?
      </Text>
      <Text className="text-[15px] leading-5 text-muted-foreground">
        Todos os serviços são prestados, coordenados e acompanhados pelo Bazar do Bié Serviços.
      </Text>
      {categories.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -space.inset }}
          contentContainerStyle={{ gap: space.stack, paddingHorizontal: space.inset, paddingTop: space.stack }}
        >
          {[{ id: "todas", name: "Todos" }, ...categories].map((entry) => (
            <Chip key={entry.id} label={entry.name} selected={entry.id === category} onPress={() => setCategory(entry.id)} />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );

  const empty =
    loading && !data ? (
      <RowsSkeleton />
    ) : failed ? (
      <LoadFailed message="Não foi possível carregar os serviços." onRetry={reload} />
    ) : (
      <View className="gap-inline py-pause">
        <Text className="text-center text-[17px] font-semibold text-foreground">Estamos a preparar o catálogo</Text>
        <Text className="text-center text-[15px] text-muted-foreground">Novos serviços serão apresentados aqui em breve.</Text>
      </View>
    );

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: c.background }}
      data={failed && !data ? [] : visible}
      keyExtractor={(service) => service.id}
      contentInsetAdjustmentBehavior="automatic"
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      refreshControl={<RefreshControl refreshing={loading && Boolean(data)} onRefresh={reload} tintColor={c.primary} />}
      ItemSeparatorComponent={() => <View style={{ height: space.inset }} />}
      contentContainerStyle={{
        width: "100%",
        maxWidth: READABLE_WIDTH,
        alignSelf: "center",
        paddingHorizontal: space.inset,
        paddingTop: pad.top + space.inset,
        paddingBottom: pad.bottom + space.group,
      }}
      renderItem={({ item }) => {
        const price = servicePriceLabel(item.startingPrice);
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.title}, ${price}`}
            onPress={() => router.push({ pathname: "/servico/[id]", params: { id: item.id } })}
            className="overflow-hidden rounded-2xl border border-border bg-card active:opacity-80"
          >
            <ServicePhoto uri={item.imageUrl} label={item.title} />
            <View className="gap-stack p-inset">
              <Text className="text-[13px] font-bold uppercase text-primary">{item.categoryName ?? "Serviços"}</Text>
              <Text className="text-[20px] font-bold leading-6 text-foreground">{item.title}</Text>
              {item.description ? (
                <Text className="text-[15px] leading-5 text-muted-foreground" numberOfLines={4}>
                  {item.description}
                </Text>
              ) : null}
              <Text className="text-[18px] font-bold text-primary">{price}</Text>
              {item.modalities.length > 0 ? (
                <View className="flex-row flex-wrap gap-inline">
                  {item.modalities.slice(0, 4).map((entry) => (
                    <View key={entry} className="rounded-full bg-secondary px-3 py-1">
                      <Text className="text-[13px] text-foreground">{entry}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          </Pressable>
        );
      }}
    />
  );
}
