import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useEffect } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLedgerStore } from "../store/useLedgerStore";
import { useTheme } from "./theme";

export function ToastAndUndo() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useLedgerStore((s) => s.toast);
  const clearToast = useLedgerStore((s) => s.clearToast);
  const undoDeletedTx = useLedgerStore((s) => s.undoDeletedTx);
  const undoDeleteTransaction = useLedgerStore((s) => s.undoDeleteTransaction);
  const dismissUndo = useLedgerStore((s) => s.dismissUndo);
  const loadingScan = useLedgerStore((s) => s.loadingScan);

  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = setTimeout(() => clearToast(), 3600);
    return () => clearTimeout(timer);
  }, [toast, clearToast]);

  useEffect(() => {
    if (!undoDeletedTx) {
      return;
    }
    const timer = setTimeout(() => dismissUndo(), 5500);
    return () => clearTimeout(timer);
  }, [undoDeletedTx, dismissUndo]);

  return (
    <>
      {loadingScan ? (
        <View className="absolute inset-0 bg-black/70 items-center justify-center z-50">
          <View className="bg-surface border border-border rounded-2xl px-6 py-5 items-center gap-3">
            <ActivityIndicator size="large" color={colors.accent} />
            <Text className="text-text font-semibold text-sm">
              Extracting slip fields...
            </Text>
            <Text className="text-text-muted text-xs">
              Checking cache, running rules &amp; confidence
            </Text>
          </View>
        </View>
      ) : null}

      {toast ? (
        <View
          pointerEvents="box-none"
          className="absolute top-14 left-4 right-4 z-50 items-center"
        >
          <Pressable
            onPress={clearToast}
            className="flex-row items-center gap-2 px-4 py-3 rounded-xl bg-surface-elevated border border-border shadow-lg max-w-md w-full"
          >
            <MaterialCommunityIcons
              name={
                toast.tone === "success"
                  ? "check-circle-outline"
                  : toast.tone === "warning"
                    ? "alert-outline"
                    : toast.tone === "error"
                      ? "close-circle-outline"
                      : "information-outline"
              }
              size={18}
              color={
                toast.tone === "success"
                  ? colors.income
                  : toast.tone === "warning"
                    ? colors.warning
                    : toast.tone === "error"
                      ? colors.expense
                      : colors.accent
              }
            />
            <Text className="text-text text-xs font-medium flex-1">
              {toast.message}
            </Text>
          </Pressable>
        </View>
      ) : null}

      {undoDeletedTx ? (
        <View
          style={{ bottom: 72 + insets.bottom }}
          className="absolute left-4 right-4 z-50"
        >
          <View className="flex-row items-center justify-between bg-surface-elevated border border-border rounded-xl px-4 py-3">
            <Text className="text-text text-sm">Transaction deleted</Text>
            <Pressable onPress={undoDeleteTransaction} className="px-3 py-1">
              <Text className="text-accent font-bold text-sm">UNDO</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </>
  );
}
