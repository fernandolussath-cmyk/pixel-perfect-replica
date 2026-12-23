import { Image } from "expo-image";
import { SymbolView } from "expo-symbols";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, useWindowDimensions, View } from "react-native";

import { Chip } from "@/components/shop/Chip";
import { ProductCard, type ProductSummary } from "@/components/shop/ProductCard";
import { SelectField } from "@/components/shop/SelectField";
import { SiteHeader } from "@/components/shop/SiteHeader";
import { LoadFailed } from "@/components/shop/States";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { listHomeAds, listProducts } from "@/lib/api.gen";
import { READABLE_WIDTH } from "@/lib/layout";
import { usePlaces } from "@/lib/places";
import { rankProducts } from "@/lib/recommendations";
import { symbolProps } from "@/lib/symbols";
import { useTabInsets } from "@/lib/tab-insets";
import { space, useThemeColors } from "@/lib/theme";
import { useAsync } from "@/lib/use-async";
import { useRecommendations } from "@/lib/use-recommendations";

const MARGIN = space.inset;
const GAP = space.item;

export default function HomeScreen() {
  const c = useThemeColors();
  const pad = useTabInsets();
  const toast = useToast();
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, READABLE_WIDTH) - MARGIN * 2;
  const columnWidth = Math.floor((contentWidth - GAP) / 2);

  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [province, setProvince] = useState("");
  const [municipality, setMunicipality] = useState("");
  const [condition, setCondition] = useState("");
  const [ordering, setOrdering] = useState("recommended");
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "failed">("loading");
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const run = useRef(0);

  const places = usePlaces();
  const ads = useAsync(listHomeAds, []);
  const { profile, recordCategory, recordLocation, clearPreferences } = useRecommendations();
  // The ranking a page was loaded with stays, so products already on screen never jump.
  const ranking = useRef({ profile, ordering });
  ranking.current = { profile, ordering };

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
          ...(province ? { province } : {}),
          ...(municipality ? { municipality } : {}),
          ...(condition === "novo" || condition === "usado" ? { condition } : {}),
        });
        if (id !== run.current) return;
        const batch = ranking.current.ordering === "recent" ? result.products : rankProducts(result.products, ranking.current.profile, Date.now());
        setProducts((current) => (page === 0 ? batch : [...current, ...batch]));
        setNextPage(result.nextPage);
        setPhase("ready");
      } catch {
        if (id !== run.current) return;
        // A failed next page keeps what is already on screen.
        if (page === 0) setPhase("failed");
      }
    },
    [search, category, province, municipality, condition],
  );

  useEffect(() => {
    setPhase("loading");
    void load(0);
  }, [load, ordering]);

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

  const clearFilters = () => {
    setCategory("");
    setProvince("");
    setMunicipality("");
    setCondition("");
  };

  const adList = ads.data?.ads ?? [];
  const adScrollRef = useRef<ScrollView>(null);
  const [activeAd, setActiveAd] = useState(0);
  useEffect(() => {
    if (adList.length < 2) return;
    const timer = setInterval(() => {
      setActiveAd((current) => {
        const next = (current + 1) % adList.length;
        adScrollRef.current?.scrollTo({ x: next * contentWidth, animated: true });
        return next;
      });
    }, 4500);
    return () => clearInterval(timer);
  }, [adList.length, contentWidth]);
  const filtered = Boolean(search || category || province || municipality || condition);

  const header = (
    <View className="gap-item pb-stack">
      <SiteHeader />
      <Input
        value={query}
        onChangeText={setQuery}
        placeholder="Procurar produtos…"
        returnKeyType="search"
        autoCorrect={false}
        clearButtonMode="while-editing"
        accessibilityLabel="Pesquisar"
      />
      {adList.length > 0 ? (
        <ScrollView
          ref={adScrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          accessibilityLabel="Publicidade"
          style={{ width: contentWidth, borderRadius: 16, overflow: "hidden" }}
          onMomentumScrollEnd={(event) => setActiveAd(Math.round(event.nativeEvent.contentOffset.x / contentWidth))}
        >
          {adList.map((ad) => (
            <View key={ad.id} style={{ width: contentWidth, height: 112 }} className="bg-muted">
              <Image source={{ uri: ad.imageUrl }} style={{ width: "100%", height: "100%" }} contentFit="cover" accessibilityLabel="Publicidade" />
              <View className="absolute left-[8px] top-[8px] rounded-[6px] bg-black/65 px-[8px] py-[4px]">
                <Text className="text-[10px] font-bold text-white">PUBLICIDADE</Text>
              </View>
            </View>
          ))}
        </ScrollView>
      ) : null}
      {adList.length > 1 ? (
        <View className="flex-row items-center justify-center gap-2">
          {adList.map((ad, index) => (
            <Pressable
              key={ad.id}
              accessibilityRole="button"
              accessibilityLabel={`Ver publicidade ${index + 1}`}
              onPress={() => {
                setActiveAd(index);
                adScrollRef.current?.scrollTo({ x: index * contentWidth, animated: true });
              }}
              className="h-2 rounded-full"
              style={{ width: activeAd === index ? 18 : 7, backgroundColor: activeAd === index ? c.primary : c.border }}
            />
          ))}
        </View>
      ) : null}
      <Text accessibilityRole="header" className="pt-inline text-[22px] font-bold text-foreground">
        Todos os produtos
      </Text>
      {places.categories.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={{ marginHorizontal: -MARGIN }}
          contentContainerStyle={{ paddingHorizontal: MARGIN, gap: space.stack }}
        >
          <Chip label="Todas" selected={!category} onPress={() => setCategory("")} />
          {places.categories.map((entry) => (
            <Chip
              key={entry.slug}
              label={entry.name}
              selected={category === entry.slug}
              onPress={() => {
                setCategory(entry.slug);
                recordCategory(entry.slug);
              }}
            />
          ))}
        </ScrollView>
      ) : null}
      <View className="flex-row gap-stack">
        <SelectField
          className="flex-1"
          label="Província"
          placeholder="Província"
          value={province}
          options={[{ value: "", label: "Todas as províncias" }, ...places.provinces.map((name) => ({ value: name, label: name }))]}
          onChange={(value) => {
            setProvince(value);
            setMunicipality("");
            recordLocation(value, "");
          }}
        />
        <SelectField
          className="flex-1"
          label="Município"
          placeholder="Município"
          value={municipality}
          disabled={!province}
          options={[{ value: "", label: "Todos os municípios" }, ...places.municipalitiesOf(province).map((name) => ({ value: name, label: name }))]}
          onChange={(value) => {
            setMunicipality(value);
            recordLocation(province, value);
          }}
        />
      </View>
      <View className="flex-row gap-stack">
        <SelectField
          className="flex-1"
          label="Estado"
          placeholder="Novo e usado"
          value={condition}
          options={[
            { value: "", label: "Novo e usado" },
            { value: "novo", label: "Novo" },
            { value: "usado", label: "Usado" },
          ]}
          onChange={setCondition}
        />
        <Button variant="tinted" className="flex-1" onPress={clearFilters}>
          Limpar filtros
        </Button>
      </View>
      <View className="flex-row items-center gap-stack">
        <SelectField
          className="flex-1"
          label="Ordenar produtos"
          placeholder="Recomendados para si"
          value={ordering}
          options={[
            { value: "recommended", label: "Recomendados para si" },
            { value: "recent", label: "Mais recentes" },
          ]}
          onChange={setOrdering}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Apagar preferências de recomendações"
          onPress={() => {
            clearPreferences();
            toast.show({ message: "Interesses e localização apagados deste telemóvel" });
          }}
          className="min-h-[44px] min-w-[44px] items-center justify-center rounded-full active:bg-secondary"
        >
          <SymbolView {...symbolProps("arrow.counterclockwise")} tintColor={c.foreground} size={20} />
        </Pressable>
      </View>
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
      <LoadFailed
        message="Não foi possível carregar os produtos."
        onRetry={() => {
          setPhase("loading");
          void load(0);
        }}
      />
    ) : (
      <View className="items-center gap-stack py-pause">
        <Text className="text-center text-[17px] font-semibold text-foreground">
          {filtered ? "Não encontrámos produtos com estes filtros." : "Ainda não há produtos."}
        </Text>
        {filtered ? (
          <Button variant="tinted" onPress={() => { setQuery(""); clearFilters(); }}>
            Limpar filtros
          </Button>
        ) : null}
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
