import { Image } from "expo-image";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, RefreshControl, ScrollView, useWindowDimensions, View } from "react-native";

import { Chip } from "@/components/shop/Chip";
import { ProductCard, type ProductSummary } from "@/components/shop/ProductCard";
import { LoadFailed } from "@/components/shop/States";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { getCatalogOptions, listProducts } from "@/lib/api.gen";
import { READABLE_WIDTH } from "@/lib/layout";
import { useTabInsets } from "@/lib/tab-insets";
import { space, useThemeColors } from "@/lib/theme";
import { useAsync } from "@/lib/use-async";

const MARGIN = space.inset;
const GAP = space.item;

export default function ShopScreen() {
  const c = useThemeColors();
  const pad = useTabInsets();
  const { width } = useWindowDimensions();
  const columnWidth = Math.floor((Math.min(width, READABLE_WIDTH) - MARGIN * 2 - GAP) / 2);

  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "failed">("loading");
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const run = useRef(0);

  const options = useAsync(getCatalogOptions, []);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 350);
    return () => clearTimeout(timer);
  }, [query]);

  const load = useCallback(
    async (page: number) => {
      const id = ++run.current;
      try {
        const result = await listProducts({
          page,
          pageSize: 24,
          ...(search ? { query: search } : {}),
          ...(category ? { categorySlug: category } : {}),
        });
        if (id !== run.current) return;
        setProducts((current) => (page === 0 ? result.products : [...current, ...result.products]));
        setNextPage(result.nextPage);
        setPhase("ready");
      } catch {
        if (id !== run.current) return;
        // A failed next page keeps what is already on screen.
        if (page === 0) setPhase("failed");
      }
    },
    [search, category],
  );

  useEffect(() => {
    setPhase("loading");
    void load(0);
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load(0);
    setRefreshing(false);
  };

  const loadMore = async () => {
    if (nextPage === null || loadingMore || phase !== "ready") return;
    setLoadingMore(true);
    await load(nextPage);
    setLoadingMore(false);
  };

  const categories = options.data?.categories ?? [];

  const header = (
    <View className="gap-item pb-stack">
      <View className="flex-row items-center gap-item">
        <Image
          source={require("../../assets/logo.png")}
          style={{ width: 44, height: 44, borderRadius: 12 }}
          contentFit="contain"
          accessibilityLabel="Bazar do Bié"
        />
        <Input
          className="flex-1"
          value={query}
          onChangeText={setQuery}
          placeholder="Procurar produtos"
          returnKeyType="search"
          autoCorrect={false}
          clearButtonMode="while-editing"
          accessibilityLabel="Procurar produtos"
        />
      </View>
      {categories.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={{ marginHorizontal: -MARGIN }}
          contentContainerStyle={{ paddingHorizontal: MARGIN, gap: space.stack }}
        >
          <Chip label="Tudo" selected={category === null} onPress={() => setCategory(null)} />
          {categories.map((entry) => (
            <Chip key={entry.slug} label={entry.name} selected={category === entry.slug} onPress={() => setCategory(entry.slug)} />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );

  const empty =
    phase === "loading" ? (
      <View className="flex-row flex-wrap" style={{ gap: GAP }} accessibilityLabel="A carregar produtos">
        {Array.from({ length: 6 }, (_, index) => (
          <View key={index} style={{ width: columnWidth }} className="gap-stack">
            <View style={{ width: columnWidth, height: columnWidth }} className="rounded-[16px] bg-muted" />
            <View className="h-[14px] w-1/2 rounded-full bg-muted" />
            <View className="h-[12px] w-3/4 rounded-full bg-muted" />
          </View>
        ))}
      </View>
    ) : phase === "failed" ? (
      <LoadFailed message="Não foi possível carregar os produtos." onRetry={() => { setPhase("loading"); void load(0); }} />
    ) : (
      <View className="items-center gap-stack py-pause">
        <Text className="text-center text-[17px] font-semibold text-foreground">Nenhum produto encontrado</Text>
        <Text className="text-center text-[15px] text-muted-foreground">
          {search || category ? "Experimente outra palavra ou outra categoria." : "Os produtos aprovados aparecem aqui."}
        </Text>
      </View>
    );

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <FlatList
        data={phase === "ready" ? products : []}
        keyExtractor={(item) => item.id}
        numColumns={2}
        renderItem={({ item }) => <ProductCard product={item} width={columnWidth} />}
        columnWrapperStyle={{ gap: GAP }}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={loadingMore ? <ActivityIndicator color={c.primary} /> : undefined}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        onEndReached={loadMore}
        onEndReachedThreshold={0.6}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.primary} />}
        contentContainerStyle={{
          width: "100%",
          maxWidth: READABLE_WIDTH,
          alignSelf: "center",
          paddingHorizontal: MARGIN,
          paddingTop: pad.top + space.stack,
          paddingBottom: pad.bottom + space.group,
          gap: space.inset,
        }}
      />
    </KeyboardAvoidingView>
  );
}
