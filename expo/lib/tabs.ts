import type { AndroidSymbol, SFSymbol } from "expo-symbols";

export type AppTab = {
  name: string;
  title: string;
  sf: { default: SFSymbol; selected: SFSymbol };
  md: AndroidSymbol;
  web: AndroidSymbol;
};

// One list for the phone tab bar and Quick view's, so they cannot drift apart.
export const tabs: AppTab[] = [
  { name: "index", title: "Loja", sf: { default: "bag", selected: "bag.fill" }, md: "shopping_bag", web: "shopping_bag" },
  { name: "servicos", title: "Serviços", sf: { default: "wrench.and.screwdriver", selected: "wrench.and.screwdriver.fill" }, md: "build", web: "build" },
  { name: "carrinho", title: "Carrinho", sf: { default: "cart", selected: "cart.fill" }, md: "shopping_cart", web: "shopping_cart" },
  { name: "conta", title: "Conta", sf: { default: "person", selected: "person.fill" }, md: "person", web: "person" },
];

// The brand magenta from the official logo, and its light tint for Android's selected-tab pill.
export const accent = "#c63c8a";
export const accentTint = "#f6dbe9";
