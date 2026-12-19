import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import React from "react";
import { View } from "react-native";
import { useLedgerStore } from "../../store/useLedgerStore";
import { COLORS } from "../../ui/theme";

function TabPillIcon({
  name,
  focused,
  color,
}: {
  name: keyof typeof MaterialCommunityIcons.glyphMap;
  focused: boolean;
  color: string;
}) {
  return (
    <View
      className={`w-14 h-8 rounded-full items-center justify-center ${
        focused ? "bg-surface-active" : "bg-transparent"
      }`}
    >
      <MaterialCommunityIcons
        name={name}
        size={21}
        color={focused ? COLORS.accent : color}
      />
    </View>
  );
}

export default function TabsLayout() {
  const readyCount = useLedgerStore((s) => s.readyQueueItems.length);
  const resolveColor = (c: unknown): string =>
    typeof c === "string" ? c : COLORS.textMuted;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: COLORS.surface,
          borderTopColor: COLORS.border,
          borderTopWidth: 1,
          height: 68,
          paddingBottom: 10,
          paddingTop: 8,
        },
        tabBarActiveTintColor: COLORS.accent,
        tabBarInactiveTintColor: COLORS.textMuted,
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600",
          marginTop: 2,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Accounts",
          tabBarIcon: ({ color, focused }) => (
            <TabPillIcon
              name="wallet-outline"
              focused={focused}
              color={resolveColor(color)}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="categories"
        options={{
          title: "Categories",
          tabBarIcon: ({ color, focused }) => (
            <TabPillIcon
              name="shape-outline"
              focused={focused}
              color={resolveColor(color)}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="operations"
        options={{
          title: "Operations",
          tabBarBadge: readyCount > 0 ? readyCount : undefined,
          tabBarBadgeStyle: {
            backgroundColor: COLORS.warning,
            color: COLORS.bg,
            fontSize: 10,
            fontWeight: "700",
          },
          tabBarIcon: ({ color, focused }) => (
            <TabPillIcon
              name="receipt-text-outline"
              focused={focused}
              color={resolveColor(color)}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="statistics"
        options={{
          title: "Statistics",
          tabBarIcon: ({ color, focused }) => (
            <TabPillIcon
              name="chart-box-outline"
              focused={focused}
              color={resolveColor(color)}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: "More",
          tabBarIcon: ({ color, focused }) => (
            <TabPillIcon
              name="dots-grid"
              focused={focused}
              color={resolveColor(color)}
            />
          ),
        }}
      />
    </Tabs>
  );
}
