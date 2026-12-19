import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useState } from "react";
import { Alert, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { formatMoney } from "../../domain/money";
import type { AccountWithBalance } from "../../domain/types";
import { useLedgerStore } from "../../store/useLedgerStore";
import { OverallBalanceHeader } from "../../ui/OverallBalanceHeader";
import { useTheme } from "../../ui/theme";
import { useSlipScanner } from "../../ui/useSlipScanner";

type AccountsSubTab = "accounts" | "total";

export default function AccountsScreen() {
  const { colors, themeVars } = useTheme();
  const accounts = useLedgerStore((s) => s.accounts);
  const settings = useLedgerStore((s) => s.settings);
  const openNewEntry = useLedgerStore((s) => s.openNewEntry);
  const updateAccount = useLedgerStore((s) => s.updateAccount);
  const showToast = useLedgerStore((s) => s.showToast);

  const { promptScanSource } = useSlipScanner();

  const [subTab, setSubTab] = useState<AccountsSubTab>("accounts");
  const [showTip, setShowTip] = useState(true);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);

  const selectedAccount = selectedAccountId
    ? accounts.find((a) => a.id === selectedAccountId) ?? null
    : null;

  const regularAccounts = accounts.filter((a) => a.groupType === "account");
  const savingsAccounts = accounts.filter((a) => a.groupType === "savings");

  const regularTotal = regularAccounts.reduce((s, a) => s + a.balanceMinor, 0);
  const savingsTotal = savingsAccounts.reduce((s, a) => s + a.balanceMinor, 0);

  const formatAmount = (minor: number, currency: string) =>
    formatMoney(minor, currency, {
      hideValue: settings.hideBalances,
      showDecimals: false,
    });

  const handleToggleStar = (acc: AccountWithBalance) => {
    void Haptics.selectionAsync();
    updateAccount(acc.id, { isDefault: (acc.isDefault ?? 0) === 1 ? 0 : 1 });
  };

  const handleArchiveFromSheet = (acc: AccountWithBalance) => {
    if (accounts.length <= 1) {
      showToast("At least one active account is required.", "warning");
      return;
    }
    Alert.alert(
      "Move to archive?",
      `Archive "${acc.name}"? Past transactions will remain intact.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Move to archive",
          onPress: () => {
            setSelectedAccountId(null);
            updateAccount(acc.id, { archived: 1 });
          },
        },
      ],
    );
  };

  const renderAccountCard = (acc: AccountWithBalance) => {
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
          void Haptics.selectionAsync();
          setSelectedAccountId(acc.id);
        }}
        className="bg-bg rounded-2xl p-4 border border-border mb-3"
      >
        <View className="flex-row items-center gap-3.5">
          <View className="relative">
            <View
              className="w-12 h-12 rounded-xl items-center justify-center"
              style={{ backgroundColor: `${acc.color ?? colors.accent}1E` }}
            >
              <MaterialCommunityIcons
                name={(acc.icon ?? "wallet-outline") as keyof typeof MaterialCommunityIcons.glyphMap}
                size={23}
                color={acc.color ?? colors.accent}
              />
            </View>
            {(acc.isDefault ?? 0) === 1 ? (
              <View className="absolute -bottom-1 -right-1">
                <MaterialCommunityIcons name="star" size={14} color={colors.accent} />
              </View>
            ) : null}
          </View>

          <View className="flex-1">
            <Text className="text-text text-sm font-medium">{acc.name}</Text>
            <Text
              className="text-lg font-semibold mt-0.5"
              style={{ color: balanceColor }}
            >
              {formatAmount(acc.balanceMinor, acc.currency)}
            </Text>
          </View>

          {(acc.includeInOverall ?? 1) === 0 ? (
            <MaterialCommunityIcons
              name="eye-off-outline"
              size={16}
              color={colors.textMuted}
            />
          ) : null}
        </View>

        {acc.description ? (
          <Text className="text-text-muted text-xs mt-2.5">{acc.description}</Text>
        ) : null}
      </Pressable>
    );
  };

  const renderTotalSummaryCard = (title: string, list: AccountWithBalance[]) => {
    const included = list.filter((a) => (a.includeInOverall ?? 1) === 1);
    const assetsMinor = included
      .filter((a) => a.balanceMinor > 0)
      .reduce((s, a) => s + a.balanceMinor, 0);
    const debtMinor = included
      .filter((a) => a.balanceMinor < 0)
      .reduce((s, a) => s + a.balanceMinor, 0);
    const netMinor = assetsMinor + debtMinor;
    const isNegative = netMinor < 0;

    return (
      <View className="mb-5">
        <Text className="text-text text-lg font-medium mb-2.5 px-1">{title}</Text>
        <View className="rounded-2xl border border-border overflow-hidden bg-bg">
          <View className="p-4 gap-3">
            <View className="flex-row items-center justify-between">
              <Text className="text-text text-base font-medium">{settings.currency}</Text>
              <Text className="text-income text-base font-semibold">
                {formatAmount(assetsMinor, settings.currency)}
              </Text>
            </View>
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-2">
                <View className="w-2 h-2 rounded-full bg-text" />
                <Text className="text-text text-base">Debt</Text>
              </View>
              <Text className="text-expense text-base font-semibold">
                {formatAmount(debtMinor, settings.currency)}
              </Text>
            </View>
          </View>

          <View
            className="py-3.5 items-center border-t"
            style={{
              backgroundColor: isNegative
                ? "rgba(248, 113, 113, 0.12)"
                : "rgba(52, 211, 153, 0.12)",
              borderTopColor: isNegative
                ? "rgba(248, 113, 113, 0.35)"
                : "rgba(52, 211, 153, 0.35)",
            }}
          >
            <Text
              className="text-lg font-semibold"
              style={{ color: isNegative ? colors.expense : colors.income }}
            >
              {formatAmount(netMinor, settings.currency)}
            </Text>
          </View>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-bg" edges={["top"]}>
      <OverallBalanceHeader
        leftIcon="camera-outline"
        onLeftPress={promptScanSource}
        leftAccessibilityLabel="Scan receipt or bank slip"
        rightIcon="plus"
        onRightPress={() => router.push({ pathname: "/change-account", params: { group: "account" } })}
        rightAccessibilityLabel="Add financial account"
      />

      {/* Underline Sub-Tabs: Accounts | Total */}
      <View className="flex-row border-b border-border">
        {(
          [
            ["accounts", "Accounts"],
            ["total", "Total"],
          ] as const
        ).map(([key, label]) => {
          const active = subTab === key;
          return (
            <Pressable
              key={key}
              onPress={() => setSubTab(key)}
              className={`flex-1 py-3 items-center border-b-2 ${
                active ? "border-accent" : "border-transparent"
              }`}
            >
              <Text
                className={`text-sm font-semibold ${
                  active ? "text-text" : "text-text-muted"
                }`}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
        showsVerticalScrollIndicator={false}
      >
        {subTab === "accounts" ? (
          <>
            {showTip ? (
              <Pressable
                onPress={promptScanSource}
                className="flex-row items-center gap-3 bg-surface rounded-2xl px-4 py-3.5 mb-5 border border-border/70"
              >
                <MaterialCommunityIcons
                  name="information-outline"
                  size={22}
                  color={colors.text}
                />
                <Text className="text-text text-xs leading-5 flex-1">
                  Tap any account for quick actions (Edit, Operations, Top up, Transfer, Debit), or tap here to scan a slip.
                </Text>
                <Pressable onPress={() => setShowTip(false)} hitSlop={8}>
                  <MaterialCommunityIcons name="close" size={18} color={colors.textMuted} />
                </Pressable>
              </Pressable>
            ) : null}

            {/* Accounts Group */}
            <View className="flex-row items-center justify-between mb-3 px-1">
              <Text className="text-text text-lg font-medium">Accounts</Text>
              <Text
                className="text-base font-semibold"
                style={{
                  color:
                    regularTotal < 0
                      ? colors.expense
                      : regularTotal > 0
                        ? colors.income
                        : colors.textMuted,
                }}
              >
                {formatAmount(regularTotal, settings.currency)}
              </Text>
            </View>
            {regularAccounts.map(renderAccountCard)}

            <Pressable
              onPress={() =>
                router.push({ pathname: "/change-account", params: { group: "account" } })
              }
              className="flex-row items-center gap-3.5 rounded-2xl p-4 border border-dashed border-border mb-6"
            >
              <View className="w-11 h-11 rounded-xl bg-surface items-center justify-center">
                <MaterialCommunityIcons name="plus" size={22} color={colors.textMuted} />
              </View>
              <Text className="text-text-muted text-base font-medium">
                Add financial account
              </Text>
            </Pressable>

            {/* Savings Group */}
            <View className="flex-row items-center justify-between mb-3 px-1">
              <Text className="text-text text-lg font-medium">Savings</Text>
              <Text
                className="text-base font-semibold"
                style={{
                  color:
                    savingsTotal < 0
                      ? colors.expense
                      : savingsTotal > 0
                        ? colors.income
                        : colors.textMuted,
                }}
              >
                {formatAmount(savingsTotal, settings.currency)}
              </Text>
            </View>
            {savingsAccounts.map(renderAccountCard)}

            <Pressable
              onPress={() =>
                router.push({ pathname: "/change-account", params: { group: "savings" } })
              }
              className="flex-row items-center gap-3.5 rounded-2xl p-4 border border-dashed border-border"
            >
              <View className="w-11 h-11 rounded-xl bg-surface items-center justify-center">
                <MaterialCommunityIcons name="plus" size={22} color={colors.textMuted} />
              </View>
              <Text className="text-text-muted text-base font-medium">
                Add savings account
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text className="text-text-muted text-xs text-center mb-4">
              Live derived balances included in overall total
            </Text>
            {renderTotalSummaryCard("Total", accounts)}
            {renderTotalSummaryCard("Accounts", regularAccounts)}
            {renderTotalSummaryCard("Savings", savingsAccounts)}
          </>
        )}
      </ScrollView>

      {/* Floating Action Button */}
      <Pressable
        onPress={() => openNewEntry({ type: "expense" })}
        className="absolute bottom-5 right-5 w-14 h-14 rounded-2xl bg-accent items-center justify-center shadow-lg"
        accessibilityLabel="Add transaction"
      >
        <MaterialCommunityIcons name="plus" size={28} color={colors.bg} />
      </Pressable>

      {/* Account Quick-Action Bottom Sheet (exact Screenshot 5!) */}
      <Modal
        visible={selectedAccount !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedAccountId(null)}
      >
        <Pressable
          style={themeVars}
          className="flex-1 bg-black/70 justify-end"
          onPress={() => setSelectedAccountId(null)}
        >
          {selectedAccount ? (
            <Pressable
              onPress={(e) => e.stopPropagation()}
              className="bg-surface rounded-t-3xl border-t border-border px-5 pt-5 pb-9"
            >
              {/* Account Summary Card */}
              <View className="bg-bg rounded-2xl p-4 border border-border mb-6">
                <View className="flex-row items-center justify-between mb-4">
                  <View className="flex-row items-center gap-3">
                    <View
                      className="w-12 h-12 rounded-xl items-center justify-center"
                      style={{
                        backgroundColor: `${selectedAccount.color ?? colors.accent}20`,
                      }}
                    >
                      <MaterialCommunityIcons
                        name={(selectedAccount.icon ?? "wallet-outline") as keyof typeof MaterialCommunityIcons.glyphMap}
                        size={23}
                        color={selectedAccount.color ?? colors.accent}
                      />
                    </View>
                    <Text className="text-text text-xl font-medium">
                      {selectedAccount.name}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => handleToggleStar(selectedAccount)}
                    className="p-2"
                    accessibilityLabel="Toggle primary account star"
                  >
                    <MaterialCommunityIcons
                      name={(selectedAccount.isDefault ?? 0) === 1 ? "star" : "star-outline"}
                      size={22}
                      color={
                        (selectedAccount.isDefault ?? 0) === 1
                          ? colors.accent
                          : colors.textMuted
                      }
                    />
                  </Pressable>
                </View>

                <Text className="text-text-muted text-xs text-center">
                  Current balance
                </Text>
                <Text
                  className="text-2xl font-semibold text-center mt-1"
                  style={{
                    color:
                      selectedAccount.balanceMinor < 0
                        ? colors.expense
                        : selectedAccount.balanceMinor > 0
                          ? colors.income
                          : colors.textMuted,
                  }}
                >
                  {formatAmount(
                    selectedAccount.balanceMinor,
                    selectedAccount.currency,
                  )}
                </Text>
              </View>

              {/* 2x3 Action Grid matching Screenshot 5 */}
              <View className="gap-5">
                <View className="flex-row justify-between">
                  <Pressable
                    onPress={() => {
                      const id = selectedAccount.id;
                      setSelectedAccountId(null);
                      router.push({ pathname: "/change-account", params: { id } });
                    }}
                    className="flex-1 items-center gap-2"
                  >
                    <View
                      className="w-14 h-14 rounded-2xl items-center justify-center"
                      style={{ backgroundColor: "rgba(192, 132, 252, 0.18)" }}
                    >
                      <MaterialCommunityIcons
                        name="pencil-outline"
                        size={24}
                        color="#C084FC"
                      />
                    </View>
                    <Text className="text-text text-xs font-medium">Edit</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => handleArchiveFromSheet(selectedAccount)}
                    className="flex-1 items-center gap-2"
                  >
                    <View
                      className="w-14 h-14 rounded-2xl items-center justify-center"
                      style={{ backgroundColor: "rgba(148, 163, 184, 0.18)" }}
                    >
                      <MaterialCommunityIcons
                        name="archive-arrow-down-outline"
                        size={24}
                        color={colors.textMuted}
                      />
                    </View>
                    <Text className="text-text text-xs font-medium text-center">
                      Move to archive
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      const id = selectedAccount.id;
                      setSelectedAccountId(null);
                      router.push({ pathname: "/account-operations", params: { id } });
                    }}
                    className="flex-1 items-center gap-2"
                  >
                    <View
                      className="w-14 h-14 rounded-2xl items-center justify-center"
                      style={{ backgroundColor: "rgba(56, 189, 248, 0.18)" }}
                    >
                      <MaterialCommunityIcons
                        name="receipt-text-outline"
                        size={24}
                        color="#38BDF8"
                      />
                    </View>
                    <Text className="text-text text-xs font-medium">Operations</Text>
                  </Pressable>
                </View>

                <View className="flex-row justify-between">
                  <Pressable
                    onPress={() => {
                      const id = selectedAccount.id;
                      setSelectedAccountId(null);
                      openNewEntry({ type: "income", accountId: id });
                    }}
                    className="flex-1 items-center gap-2"
                  >
                    <View
                      className="w-14 h-14 rounded-2xl items-center justify-center"
                      style={{ backgroundColor: "rgba(52, 211, 153, 0.18)" }}
                    >
                      <MaterialCommunityIcons
                        name="arrow-down"
                        size={24}
                        color={colors.income}
                      />
                    </View>
                    <Text className="text-text text-xs font-medium">Top up</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      const id = selectedAccount.id;
                      setSelectedAccountId(null);
                      openNewEntry({ type: "transfer", accountId: id });
                    }}
                    className="flex-1 items-center gap-2"
                  >
                    <View
                      className="w-14 h-14 rounded-2xl items-center justify-center"
                      style={{ backgroundColor: "rgba(251, 191, 36, 0.18)" }}
                    >
                      <MaterialCommunityIcons
                        name="arrow-right"
                        size={24}
                        color={colors.warning}
                      />
                    </View>
                    <Text className="text-text text-xs font-medium">Transfer</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      const id = selectedAccount.id;
                      setSelectedAccountId(null);
                      openNewEntry({ type: "expense", accountId: id });
                    }}
                    className="flex-1 items-center gap-2"
                  >
                    <View
                      className="w-14 h-14 rounded-2xl items-center justify-center"
                      style={{ backgroundColor: "rgba(248, 113, 113, 0.18)" }}
                    >
                      <MaterialCommunityIcons
                        name="arrow-up"
                        size={24}
                        color={colors.expense}
                      />
                    </View>
                    <Text className="text-text text-xs font-medium">Debit</Text>
                  </Pressable>
                </View>
              </View>
            </Pressable>
          ) : null}
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
