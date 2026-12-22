import { Tabs } from "expo-router/js-tabs";
import { SymbolView } from "expo-symbols";

import { FloatingTabBar } from "@/components/floating-tab-bar";
import { useCart } from "@/lib/cart";
import { tabs } from "@/lib/tabs";
import { useThemeColors } from "@/lib/theme";

export default function TabsLayout() {
  const c = useThemeColors();
  const { count } = useCart();
  return (
    <Tabs
      screenOptions={{ headerShown: false, tabBarActiveTintColor: c.primary }}
      tabBar={(props) => <FloatingTabBar {...props} />}
    >
      {tabs.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            title: tab.title,
            tabBarBadge: tab.name === "carrinho" && count > 0 ? count : undefined,
            tabBarIcon: ({ color, size }) => <SymbolView name={{ web: tab.web }} tintColor={color} size={size} />,
          }}
        />
      ))}
    </Tabs>
  );
}
