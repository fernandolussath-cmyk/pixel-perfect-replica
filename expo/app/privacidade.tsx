import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Text } from "@/components/ui/Text";
import { READABLE_WIDTH } from "@/lib/layout";
import { space, useThemeColors } from "@/lib/theme";

const sections: { title: string; body: string }[] = [
  {
    title: "Que dados recolhemos",
    body: "Ao criar conta guardamos o seu email. Ao encomendar ou pedir um serviço guardamos o nome, os números de telefone, a morada, o município e os pontos de referência que indicar, e os produtos ou serviços pedidos.",
  },
  {
    title: "Para que os usamos",
    body: "Para registar a encomenda, para o vendedor ou a equipa do Bazar do Bié o contactar e fazer a entrega, e para lhe mostrar o estado dos seus pedidos. Se autorizar no checkout, enviamos uma confirmação para o seu WhatsApp.",
  },
  {
    title: "Quem os vê",
    body: "O vendedor do produto que encomendou vê o seu nome, contacto e morada de entrega. A administração do Bazar do Bié vê os pedidos para os acompanhar. Não vendemos os seus dados.",
  },
  {
    title: "Neste telemóvel",
    body: "O carrinho e os últimos dados de contacto ficam guardados no telemóvel para não ter de os escrever outra vez. A sessão fica guardada de forma protegida.",
  },
  {
    title: "Eliminar a conta",
    body: "Pode eliminar a conta em Conta › Eliminar conta. As encomendas já feitas ficam nos registos do vendedor, sem ligação à sua conta.",
  },
  {
    title: "Contacto",
    body: "Para qualquer questão sobre os seus dados, fale com a administração do Bazar do Bié pelo WhatsApp +244 931 243 054.",
  },
];

export default function PrivacyScreen() {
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
        padding: space.margin,
        paddingBottom: insets.bottom + space.group,
        gap: space.group,
      }}
    >
      {sections.map((section) => (
        <View key={section.title} className="gap-stack">
          <Text accessibilityRole="header" className="text-[22px] font-bold text-foreground">
            {section.title}
          </Text>
          <Text className="text-[17px] leading-6 text-foreground">{section.body}</Text>
        </View>
      ))}
    </ScrollView>
  );
}
