import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Alert, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { formatMoney, parseMajorInput } from "../../domain/money";
import type { AccountGroupType, AccountWithBalance } from "../../domain/types";
import { useLedgerStore } from "../../store/useLedgerStore";
import { OverallBalanceHeader } from "../../ui/OverallBalanceHeader";
import { COLORS } from "../../ui/theme";
import { useSlipScanner } from "../../ui/useSlipScanner";

type AccountsSubTab = "accounts" | "total";

export default function AccountsScreen() {
  const accounts = useLedgerStore((s) => s.accounts);
  const settings = useLedgerStore((s) => s.settings);
  const openNewEntry = useLedgerStore((s) => s.openNewEntry);
  const createAccount = useLedgerStore((s) => s.createAccount);
  const updateAccount = useLedgerStore((s) => s.updateAccount);
  const showToast = useLedgerStore((s) => s.showToast);

  const { promptScanSource } = useSlipScanner();

  const [subTab, setSubTab] = useState<AccountsSubTab>("accounts");
  const [showTip, setShowTip] = useState(true);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [groupType, setGroupType] = useState<AccountGroupType>("account");
  const [openingText, setOpeningText] = useState("0");

  const regularAccounts = accounts.filter((a) => a.groupType === "account");
  const savingsAccounts = accounts.filter((a) => a.groupType === "savings");

  const regularTotal = regularAccounts.reduce((s, a) => s + a.balanceMinor, 0);
  const savingsTotal = savingsAccounts.reduce((s, a) => s + a.balanceMinor, 0);

  const openAddModal = (defaultGroup: AccountGroupType) => {
    setEditingAccountId(null);
    setGroupType(defaultGroup);
    setName("");
    setOpeningText("0");
    setAddModalOpen(true);
  };

  const openEditModal = (acc: AccountWithBalance) => {
    setEditingAccountId(acc.id);
    setGroupType(acc.groupType);
    setName(acc.name);
    setOpeningText((acc.openingBalanceMinor / 100).toFixed(2).replace(/\.00$/, ""));
    setAddModalOpen(true);
  };

  const handleSaveAccount = () => {
    if (!name.trim()) {
      showToast("Account name is required.", "error");
      return;
    }
    const openingMinor = openingText.trim() ? parseMajorInput(openingText) : 0;
    if (openingMinor === null) {
      showToast("Opening balance must be a valid number.", "error");
      return;
    }
    if (editingAccountId) {
      updateAccount(editingAccountId, {
        name: name.trim(),
        groupType,
        openingBalanceMinor: openingMinor,
      });
    } else {
      createAccount({
        name: name.trim(),
        groupType,
        openingBalanceMinor: openingMinor,
        icon: groupType === "savings" ? "auto-fix" : "credit-card-outline",
        color: groupType === "savings" ? "#A78BFA" : COLORS.accent,
      });
    }
    setAddModalOpen(false);
  };

  const handleArchiveAccount = () => {
    if (!editingAccountId) {
      return;
    }
    if (accounts.length <= 1) {
      showToast("At least one active account is required.", "warning");
      return;
    }
    const id = editingAccountId;
    Alert.alert(
      "Archive account?",
      "Archived accounts are hidden from lists, while past transactions remain intact.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Archive",
          style: "destructive",
          onPress: () => {
            updateAccount(id, { archived: 1 });
            setAddModalOpen(false);
          },
        },
      ],
    );
  };

  const formatAmount = (minor: number, currency: string) =>
    formatMoney(minor, currency, {
      hideValue: settings.hideBalances,
      showDecimals: false,
    });

  const renderAccountCard = (acc: AccountWithBalance) => {
    const balanceColor =
      acc.balanceMinor < 0
        ? COLORS.expense
        : acc.balanceMinor > 0
          ? COLORS.income
          : COLORS.textMuted;

    return (
      <Pressable
        key={acc.id}
        onPress={() => openNewEntry({ accountId: acc.id })}
        onLongPress={() => openEditModal(acc)}
        className="flex-row items-center gap-3.5 bg-bg rounded-2xl p-4 border border-border mb-3"
      >
        <View
          className="w-12 h-12 rounded-xl items-center justify-center"
          style={{ backgroundColor: `${acc.color ?? COLORS.accent}1E` }}
        >
          <MaterialCommunityIcons
            name={(acc.icon ?? "wallet-outline") as keyof typeof MaterialCommunityIcons.glyphMap}
            size={23}
            color={acc.color ?? COLORS.accent}
          />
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

        <View className="flex-row items-center gap-2">
          <Pressable
            onPress={() => openEditModal(acc)}
            className="w-9 h-9 rounded-xl bg-surface items-center justify-center border border-border"
            accessibilityLabel={`Edit ${acc.name}`}
          >
            <MaterialCommunityIcons
              name="pencil-outline"
              size={17}
              color={COLORS.textMuted}
            />
          </Pressable>
          <Pressable
            onPress={() => openNewEntry({ type: "transfer", accountId: acc.id })}
            className="w-9 h-9 rounded-xl bg-surface items-center justify-center border border-border"
            accessibilityLabel={`Transfer from ${acc.name}`}
          >
            <MaterialCommunityIcons
              name="swap-horizontal"
              size={18}
              color={COLORS.textMuted}
            />
          </Pressable>
        </View>
      </Pressable>
    );
  };

  const renderTotalSummaryCard = (title: string, list: AccountWithBalance[]) => {
    const assetsMinor = list
      .filter((a) => a.balanceMinor > 0)
      .reduce((s, a) => s + a.balanceMinor, 0);
    const debtMinor = list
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
              style={{ color: isNegative ? COLORS.expense : COLORS.income }}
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
        onRightPress={() => openAddModal("account")}
        rightAccessibilityLabel="Add financial account"
      />

      {/* Clean Underline Sub-Tabs: Accounts | Total (matching Screenshots 13-15) */}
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
            {/* Dismissible Info Banner */}
            {showTip ? (
              <Pressable
                onPress={promptScanSource}
                className="flex-row items-center gap-3 bg-surface rounded-2xl px-4 py-3.5 mb-5 border border-border/70"
              >
                <MaterialCommunityIcons
                  name="information-outline"
                  size={22}
                  color={COLORS.text}
                />
                <Text className="text-text text-xs leading-5 flex-1">
                  Tap an account to add an entry, or tap here to scan a receipt/bank slip with AI confidence checks.
                </Text>
                <Pressable onPress={() => setShowTip(false)} hitSlop={8}>
                  <MaterialCommunityIcons name="close" size={18} color={COLORS.textMuted} />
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
                      ? COLORS.expense
                      : regularTotal > 0
                        ? COLORS.income
                        : COLORS.textMuted,
                }}
              >
                {formatAmount(regularTotal, settings.currency)}
              </Text>
            </View>
            {regularAccounts.map(renderAccountCard)}

            <Pressable
              onPress={() => openAddModal("account")}
              className="flex-row items-center gap-3.5 rounded-2xl p-4 border border-dashed border-border mb-6"
            >
              <View className="w-11 h-11 rounded-xl bg-surface items-center justify-center">
                <MaterialCommunityIcons name="plus" size={22} color={COLORS.textMuted} />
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
                      ? COLORS.expense
                      : savingsTotal > 0
                        ? COLORS.income
                        : COLORS.textMuted,
                }}
              >
                {formatAmount(savingsTotal, settings.currency)}
              </Text>
            </View>
            {savingsAccounts.map(renderAccountCard)}

            <Pressable
              onPress={() => openAddModal("savings")}
              className="flex-row items-center gap-3.5 rounded-2xl p-4 border border-dashed border-border"
            >
              <View className="w-11 h-11 rounded-xl bg-surface items-center justify-center">
                <MaterialCommunityIcons name="plus" size={22} color={COLORS.textMuted} />
              </View>
              <Text className="text-text-muted text-base font-medium">
                Add savings account
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            <Text className="text-text-muted text-xs text-center mb-4">
              Live derived balances across accounts &amp; savings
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
        <MaterialCommunityIcons name="plus" size={28} color={COLORS.bg} />
      </Pressable>

      {/* Add Account Modal */}
      <Modal
        visible={addModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setAddModalOpen(false)}
      >
        <View className="flex-1 bg-black/75 items-center justify-center px-5">
          <View className="w-full max-w-md bg-surface rounded-3xl border border-border p-5">
            <Text className="text-text text-xl font-semibold mb-4">
              {editingAccountId
                ? "Edit Account"
                : `New ${groupType === "savings" ? "Savings" : "Financial"} Account`}
            </Text>
            <Text className="text-text-muted text-xs mb-1.5">Account Name</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="e.g. Commercial Bank"
              placeholderTextColor={COLORS.textMuted}
              className="bg-bg text-text rounded-2xl px-4 py-3 border border-border mb-3"
            />
            <Text className="text-text-muted text-xs mb-1.5">Group</Text>
            <View className="flex-row gap-2 mb-3">
              {(["account", "savings"] as const).map((g) => (
                <Pressable
                  key={g}
                  onPress={() => setGroupType(g)}
                  className={`flex-1 py-2.5 rounded-xl border items-center ${
                    groupType === g
                      ? "bg-surface-active border-accent"
                      : "bg-bg border-border"
                  }`}
                >
                  <Text
                    className={`text-sm font-medium capitalize ${
                      groupType === g ? "text-accent" : "text-text-muted"
                    }`}
                  >
                    {g}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text className="text-text-muted text-xs mb-1.5">
              Opening Balance ({settings.currency})
            </Text>
            <TextInput
              value={openingText}
              onChangeText={setOpeningText}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={COLORS.textMuted}
              className="bg-bg text-text rounded-2xl px-4 py-3 border border-border mb-5"
            />
            <View className="flex-row gap-3">
              <Pressable
                onPress={() => setAddModalOpen(false)}
                className="flex-1 py-3.5 rounded-full bg-surface-elevated items-center"
              >
                <Text className="text-text-muted font-semibold">Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleSaveAccount}
                className="flex-1 py-3.5 rounded-full bg-accent items-center"
              >
                <Text className="text-bg font-bold">Save</Text>
              </Pressable>
            </View>
            {editingAccountId ? (
              <Pressable
                onPress={handleArchiveAccount}
                className="mt-3 py-3 rounded-full bg-expense/15 border border-expense/40 items-center"
              >
                <Text className="text-expense font-semibold text-sm">Archive Account</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
