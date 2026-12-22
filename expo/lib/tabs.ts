import type { AndroidSymbol, SFSymbol } from "expo-symbols";

export type AppTab = {
  name: string;
  title: string;
  sf: { default: SFSymbol; selected: SFSymbol };
  md: AndroidSymbol;
  web: AndroidSymbol;
};

// The website's own four sections, in one list for the phone tab bar and Quick view's.
export const tabs: AppTab[] = [
  { name: "index", title: "Início", sf: { default: "house", selected: "house.fill" }, md: "home", web: "home" },
  { name: "servicos", title: "Serviços", sf: { default: "briefcase", selected: "briefcase.fill" }, md: "work", web: "work" },
  { name: "mototaxi", title: "Bazar Seguro", sf: { default: "bicycle", selected: "bicycle" }, md: "two_wheeler", web: "two_wheeler" },
  { name: "conta", title: "Conta", sf: { default: "person", selected: "person.fill" }, md: "person", web: "person" },
];

// The brand magenta from the official logo, and its light tint for Android's selected-tab pill.
export const accent = "#c63c8a";
export const accentTint = "#f6dbe9";
