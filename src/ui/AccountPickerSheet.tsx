import { MaterialCommunityIcons } from "@expo/vector-icons";
import React from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { formatMoney } from "../domain/money";
import type { AccountWithBalance } from "../domain/types";
import { COLORS } from "./theme";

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
  const regular = accounts.filter((a) => a.groupType === "account" && a.id !== excludeId);
  const savings = accounts.filter((a) => a.groupType === "savings" && a.id !== excludeId);

  const renderGroup = (label: string, items: AccountWithBalance[]) => {
    if (items.length === 0) {
      return null;
    }
    return (
      <View className="mb-4">
        <Text className="text-text-muted text-xs uppercase tracking-wider mb-2 px-1">
          {label}
        </Text>
        <View className="gap-2">
          {items.map((acc) => {
            const isSelected = acc.id === selectedId;
            const balanceColor =
              acc.balanceMinor < 0 ? COLORS.expense : COLORS.income;
            return (
              <Pressable
                key={acc.id}
                onPress={() => {
                  onSelect(acc.id);
                  onClose();
                }}
                className={`flex-row items-center justify-between p-3.5 rounded-xl border ${
                  isSelected
                    ? "bg-accent/15 border-accent"
                    : "bg-surface-elevated border-border"
                }`}
              >
                <View className="flex-row items-center gap-3">
                  <View
                    className="w-9 h-9 rounded-xl items-center justify-center"
                    style={{ backgroundColor: `${acc.color ?? COLORS.accent}25` }}
                  >
                    <MaterialCommunityIcons
                      name={(acc.icon ?? "wallet") as keyof typeof MaterialCommunityIcons.glyphMap}
                      size={18}
                      color={acc.color ?? COLORS.accent}
                    />
                  </View>
                  <Text className="text-text font-medium text-sm">{acc.name}</Text>
                </View>
                <Text
                  className="font-semibold text-sm"
                  style={{ color: balanceColor }}
                >
                  {formatMoney(acc.balanceMinor, acc.currency, {
                    hideValue: hideBalances,
                  })}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable className="flex-1 bg-black/65 justify-end" onPress={onClose}>
        <Pressable
          onPress={(e) => e.stopPropagation()}
          className="bg-surface rounded-t-3xl border-t border-border p-5 pb-8 max-h-[75%]"
        >
          <View className="w-10 h-1 rounded-full bg-border self-center mb-4" />
          <Text className="text-text text-base font-semibold mb-4">{title}</Text>
          <ScrollView>
            {renderGroup("Accounts", regular)}
            {renderGroup("Savings", savings)}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
