import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router/js-tabs";
import type { ComponentProps } from "react";
import { useApp } from "../../src/data/app";
import { useColors } from "../../src/ui/components";

type Icon = ComponentProps<typeof Ionicons>["name"];

export default function TabsLayout() {
  const { s } = useApp();
  const c = useColors();
  const tab = (title: string, name: Icon) => ({ title, tabBarIcon: ({ color, size }: { color: unknown; size: number }) => <Ionicons name={name} color={color as string} size={size} /> });
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: c.card },
        headerTintColor: c.ink,
        tabBarStyle: { backgroundColor: c.card, borderTopColor: c.line },
        tabBarActiveTintColor: c.brand,
        tabBarInactiveTintColor: c.muted,
      }}
    >
      <Tabs.Screen name="index" options={tab(s.tabs.today, "today-outline")} />
      <Tabs.Screen name="cards" options={tab(s.tabs.cards, "albums-outline")} />
      <Tabs.Screen name="homework" options={tab(s.tabs.homework, "create-outline")} />
      <Tabs.Screen name="profile" options={tab(s.tabs.profile, "person-outline")} />
    </Tabs>
  );
}
