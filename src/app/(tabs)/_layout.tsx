import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Tabs } from "expo-router";
import React from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLedgerStore } from "../../store/useLedgerStore";
import { useTheme } from "../../ui/theme";

function TabPillIcon({
  name,
  focused,
  color,
  accentColor,
}: {
  name: keyof typeof MaterialCommunityIcons.glyphMap;
  focused: boolean;
  color: string;
  accentColor: string;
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
        color={focused ? accentColor : color}
      />
    </View>
  );
}

export default function TabsLayout() {
  const readyCount = useLedgerStore((s) => s.readyQueueItems.length);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 10);
  const resolveColor = (c: unknown): string =>
    typeof c === "string" ? c : colors.textMuted;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 58 + bottomInset,
          paddingBottom: bottomInset,
          paddingTop: 8,
        },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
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
              accentColor={colors.accent}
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
              accentColor={colors.accent}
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
            backgroundColor: colors.warning,
            color: colors.bg,
            fontSize: 10,
            fontWeight: "700",
          },
          tabBarIcon: ({ color, focused }) => (
            <TabPillIcon
              name="receipt-text-outline"
              focused={focused}
              color={resolveColor(color)}
              accentColor={colors.accent}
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
              accentColor={colors.accent}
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
              accentColor={colors.accent}
            />
          ),
        }}
      />
    </Tabs>
  );
}
