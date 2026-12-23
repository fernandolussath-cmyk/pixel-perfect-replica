import { router, type Href } from "expo-router";
import { SymbolView } from "expo-symbols";
import * as WebBrowser from "expo-web-browser";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/Text";
import { READABLE_WIDTH } from "@/lib/layout";
import { symbolProps } from "@/lib/symbols";
import { hairline, space, useThemeColors } from "@/lib/theme";

type Entry = {
  icon: Parameters<typeof symbolProps>[0];
  label: string;
  detail?: string;
  href?: Href;
  externalUrl?: string;
};

const SITE = "https://bazardobie.shop";

// Seller, restaurant and affiliate management already exist on the website.
// The app opens those authenticated areas in the browser instead of showing an
// incomplete native replica. The admin panel is intentionally website-only.
const sections: { title?: string; entries: Entry[] }[] = [
  {
    entries: [
      { icon: "house", label: "Página inicial", href: "/" },
      { icon: "fork.knife", label: "Alimentação", detail: "Restaurantes, pratos e bebidas", href: "/alimentacao" },
      { icon: "briefcase", label: "Serviços", href: "/servicos" },
      { icon: "bicycle", label: "Bazar Seguro", detail: "Pedir uma viagem de mototáxi", href: "/mototaxi" },
      { icon: "shippingbox", label: "Bazar do Bié Express", detail: "Entregas e envios", href: "/express" },
      { icon: "bag", label: "Produtos", href: "/" },
      { icon: "magnifyingglass", label: "Acompanhar encomenda", href: "/acompanhar" },
      { icon: "person", label: "Painel do Passageiro", detail: "Cadastro para pedir viagens", href: "/passageiro" },
      { icon: "shield", label: "Cartões Seguro", href: "/cartoes" },
      { icon: "cart", label: "Carrinho", href: "/carrinho" },
      { icon: "list.bullet", label: "Os meus pedidos", href: "/pedidos" },
    ],
  },
  {
    title: "Área de trabalho",
    entries: [
      {
        icon: "storefront",
        label: "Painel do vendedor",
        detail: "Gerir produtos, vendas e encomendas",
        externalUrl: `${SITE}/painel`,
      },
      { icon: "bicycle", label: "Painel do Motorista", detail: "Pedidos, viagens e pagamentos", href: "/motorista" },
      {
        icon: "fork.knife",
        label: "Painel do Restaurante",
        detail: "Gerir pratos, pedidos e disponibilidade",
        externalUrl: `${SITE}/alimentacao-restaurante`,
      },
      {
        icon: "person.2",
        label: "Programa de afiliados",
        detail: "Convites, referências e comissões",
        externalUrl: `${SITE}/afiliados`,
      },
      { icon: "message", label: "Mensagens", detail: "Conversas com clientes e passageiros", href: "/mensagens" },
      { icon: "bell", label: "Notificações", detail: "Alertas neste dispositivo", href: "/notificacoes" },
    ],
  },
];

export default function MenuScreen() {
  const c = useThemeColors();
  const insets = useSafeAreaInsets();

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{
        width: "100%",
        maxWidth: READABLE_WIDTH,
        alignSelf: "center",
        paddingHorizontal: space.inset,
        paddingTop: space.inset,
        paddingBottom: insets.bottom + space.group,
        gap: space.group,
      }}
    >
      {sections.map((section, sectionIndex) => (
        <View key={sectionIndex} className="gap-stack">
          {section.title ? <Text className="px-inset text-[13px] font-semibold text-muted-foreground">{section.title}</Text> : null}
          <View className="overflow-hidden rounded-card bg-card">
            {section.entries.map((entry, index) => {
              const active = Boolean(entry.href || entry.externalUrl);
              const last = index === section.entries.length - 1;
              return (
                <Pressable
                  key={entry.label}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !active }}
                  accessibilityLabel={entry.label}
                  disabled={!active}
                  onPress={() => {
                    if (entry.externalUrl) {
                      void WebBrowser.openBrowserAsync(entry.externalUrl);
                      return;
                    }
                    if (!entry.href) return;
                    router.back();
                    router.navigate(entry.href);
                  }}
                  className="min-h-[52px] flex-row items-center gap-item px-inset active:bg-secondary"
                >
                  <SymbolView {...symbolProps(entry.icon)} tintColor={active ? c.primary : c.mutedForeground} size={22} />
                  <View
                    className="min-h-[52px] flex-1 flex-row items-center gap-item py-stack"
                    style={last ? undefined : { borderBottomWidth: hairline, borderBottomColor: c.border }}
                  >
                    <View className="flex-1">
                      <Text className={active ? "text-[17px] text-foreground" : "text-[17px] text-muted-foreground"}>{entry.label}</Text>
                      {entry.detail ? <Text className="text-[13px] text-muted-foreground">{entry.detail}</Text> : null}
                    </View>
                    {active ? (
                      <SymbolView {...symbolProps("chevron.right")} tintColor={c.mutedForeground} size={14} />
                    ) : (
                      <Text className="text-[13px] text-muted-foreground">Em breve</Text>
                    )}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}
