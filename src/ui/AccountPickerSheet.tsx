import { MaterialCommunityIcons } from "@expo/vector-icons";
import React from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { formatMoney } from "../domain/money";
import type { AccountWithBalance } from "../domain/types";
import { useTheme } from "./theme";

interface AccountPickerSheetProps {
  visible: boolean;
  title: string;
  accounts: readonly AccountWithBalance[];
  selectedId: string | null;
  excludeId?: string | null;
  hideBalances?: boolean;
  onSelect: (accountId: string) => void;
  onClose: () => void;
}

export function AccountPickerSheet({
  visible,
  title,
  accounts,
  selectedId,
  excludeId,
  hideBalances = false,
  onSelect,
  onClose,
}: AccountPickerSheetProps) {
  const { colors, themeVars } = useTheme();
  const insets = useSafeAreaInsets();
  const regular = accounts.filter((a) => a.groupType === "account" && a.id !== excludeId);
  const savings = accounts.filter((a) => a.groupType === "savings" && a.id !== excludeId);

  const regularTotal = regular.reduce((s, a) => s + a.balanceMinor, 0);
  const savingsTotal = savings.reduce((s, a) => s + a.balanceMinor, 0);
  const currency = accounts[0]?.currency ?? "LKR";

  const renderGroup = (label: string, totalMinor: number, items: AccountWithBalance[]) => {
    if (items.length === 0) {
      return null;
    }
    const totalColor =
      totalMinor < 0
        ? colors.expense
        : totalMinor > 0
          ? colors.income
          : colors.textMuted;

    return (
      <View className="mb-5">
        <View className="flex-row items-center justify-between mb-3 px-1">
          <Text className="text-text text-base font-medium">{label}</Text>
          <Text className="text-base font-semibold" style={{ color: totalColor }}>
            {formatMoney(totalMinor, currency, {
              hideValue: hideBalances,
              showDecimals: false,
            })}
          </Text>
        </View>

        <View className="gap-3">
          {items.map((acc) => {
            const isSelected = acc.id === selectedId;
            const balanceColor =
              acc.balanceMinor < 0
                ? colors.expense
                : acc.balanceMinor > 0
                  ? colors.income
                  : colors.textMuted;

            return (
              <Pressable
                key={acc.id}
                onPress={() => {
                  onSelect(acc.id);
                  onClose();
                }}
                className={`flex-row items-center gap-3.5 p-4 rounded-2xl border ${
                  isSelected
                    ? "bg-surface-active/40 border-accent"
                    : "bg-bg border-border"
                }`}
              >
                <View
                  className="w-12 h-12 rounded-xl items-center justify-center"
                  style={{ backgroundColor: `${acc.color ?? colors.accent}1E` }}
                >
                  <MaterialCommunityIcons
                    name={(acc.icon ?? "wallet-outline") as keyof typeof MaterialCommunityIcons.glyphMap}
                    size={22}
                    color={acc.color ?? colors.accent}
                  />
                </View>
                <View className="flex-1">
                  <Text className="text-text text-sm font-medium">{acc.name}</Text>
                  <Text
                    className="text-lg font-semibold mt-0.5"
                    style={{ color: balanceColor }}
                  >
                    {formatMoney(acc.balanceMinor, acc.currency, {
                      hideValue: hideBalances,
                      showDecimals: false,
                    })}
                  </Text>
                </View>
                {isSelected ? (
                  <MaterialCommunityIcons
                    name="check-circle"
                    size={20}
                    color={colors.accent}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={themeVars}
        className="flex-1 bg-black/70 justify-end"
        onPress={onClose}
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          style={{ paddingBottom: Math.max(insets.bottom, 16) + 16 }}
          className="bg-surface rounded-t-3xl border-t border-border px-5 pt-3 max-h-[78%]"
        >
          <View className="w-10 h-1 rounded-full bg-border self-center mb-4" />
          <Text className="text-text text-xl font-semibold text-center mb-5">
            {title}
          </Text>
          <ScrollView showsVerticalScrollIndicator={false}>
            {renderGroup("Accounts", regularTotal, regular)}
            {renderGroup("Savings", savingsTotal, savings)}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
