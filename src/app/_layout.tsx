import "../../global.css";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import React, { useEffect } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useLedgerStore } from "../store/useLedgerStore";
import { ConsentModal } from "../ui/ConsentModal";
import { EntrySheet } from "../ui/EntrySheet";
import { COLORS } from "../ui/theme";
import { ToastAndUndo } from "../ui/ToastAndUndo";

export default function RootLayout() {
  const initialize = useLedgerStore((s) => s.initialize);

  useEffect(() => {
    void initialize();
  }, [initialize]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <View className="flex-1 bg-bg">
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: COLORS.bg },
            }}
          >
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="budgets" />
            <Stack.Screen name="change-account" />
            <Stack.Screen name="account-operations" />
            <Stack.Screen name="about" />
            <Stack.Screen name="terms" />
          </Stack>
          <EntrySheet />
          <ConsentModal />
          <ToastAndUndo />
        </View>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
