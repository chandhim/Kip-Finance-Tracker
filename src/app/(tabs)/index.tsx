import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { formatMoney, parseMajorInput } from "../../domain/money";
import type { AccountGroupType, AccountWithBalance } from "../../domain/types";
import { useLedgerStore } from "../../store/useLedgerStore";
import { COLORS } from "../../ui/theme";
import { useSlipScanner } from "../../ui/useSlipScanner";

export default function AccountsScreen() {
  const accounts = useLedgerStore((s) => s.accounts);
  const netBalanceMinor = useLedgerStore((s) => s.netBalanceMinor);
  const settings = useLedgerStore((s) => s.settings);
  const updateSettings = useLedgerStore((s) => s.updateSettings);
  const openNewEntry = useLedgerStore((s) => s.openNewEntry);
  const createAccount = useLedgerStore((s) => s.createAccount);
  const showToast = useLedgerStore((s) => s.showToast);

  const { promptScanSource } = useSlipScanner();

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [groupType, setGroupType] = useState<AccountGroupType>("account");
  const [openingText, setOpeningText] = useState("0");

  const regularAccounts = accounts.filter((a) => a.groupType === "account");
  const savingsAccounts = accounts.filter((a) => a.groupType === "savings");

  const regularTotal = regularAccounts.reduce((s, a) => s + a.balanceMinor, 0);
  const savingsTotal = savingsAccounts.reduce((s, a) => s + a.balanceMinor, 0);

  const handleCreateAccount = () => {
    if (!name.trim()) {
      showToast("Account name is required.", "error");
      return;
    }
    const openingMinor = openingText.trim() ? parseMajorInput(openingText) : 0;
    if (openingMinor === null) {
      showToast("Opening balance must be a valid number.", "error");
      return;
    }
    createAccount({
      name: name.trim(),
      groupType,
      openingBalanceMinor: openingMinor,
      icon: groupType === "savings" ? "piggy-bank" : "bank",
      color: groupType === "savings" ? COLORS.warning : COLORS.accent,
    });
    setName("");
    setOpeningText("0");
    setAddModalOpen(false);
  };

  const renderCard = (acc: AccountWithBalance) => {
    const color = acc.balanceMinor < 0 ? COLORS.expense : COLORS.income;
    return (
      <Pressable
        key={acc.id}
        onPress={() => openNewEntry({ accountId: acc.id })}
        className="flex-row items-center justify-between bg-surface rounded-2xl p-4 border border-border mb-2.5"
      >
        <View className="flex-row items-center gap-3.5">
          <View
            className="w-11 h-11 rounded-2xl items-center justify-center"
            style={{ backgroundColor: `${acc.color ?? COLORS.accent}22` }}
          >
            <MaterialCommunityIcons
              name={(acc.icon ?? "wallet") as keyof typeof MaterialCommunityIcons.glyphMap}
              size={22}
              color={acc.color ?? COLORS.accent}
            />
          </View>
          <View>
            <Text className="text-text text-base font-semibold">{acc.name}</Text>
            <Text className="text-text-muted text-xs capitalize">
              {acc.groupType} • {acc.currency}
            </Text>
          </View>
        </View>
        <Text className="text-base font-bold" style={{ color }}>
          {formatMoney(acc.balanceMinor, acc.currency, {
            hideValue: settings.hideBalances,
          })}
        </Text>
      </Pressable>
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-bg" edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 100 }}>
        {/* Net Balance Header */}
        <View className="bg-surface rounded-3xl p-5 border border-border mb-5">
          <View className="flex-row items-center justify-between mb-1">
            <Text className="text-text-muted text-xs uppercase tracking-wider font-semibold">
              Net Balance
            </Text>
            <Pressable
              onPress={() => void updateSettings({ hideBalances: !settings.hideBalances })}
              className="p-1.5 rounded-lg bg-surface-elevated"
            >
              <MaterialCommunityIcons
                name={settings.hideBalances ? "eye-off-outline" : "eye-outline"}
                size={18}
                color={COLORS.textMuted}
              />
            </Pressable>
          </View>

          <Text
            className="text-3xl font-bold mb-4"
            style={{
              color: netBalanceMinor < 0 ? COLORS.expense : COLORS.text,
            }}
          >
            {formatMoney(netBalanceMinor, settings.currency, {
              hideValue: settings.hideBalances,
            })}
          </Text>

          <View className="flex-row gap-2.5">
            <Pressable
              onPress={promptScanSource}
              className="flex-1 flex-row items-center justify-center gap-2 py-2.5 rounded-xl bg-accent"
            >
              <MaterialCommunityIcons name="camera-outline" size={18} color={COLORS.bg} />
              <Text className="text-bg font-bold text-xs">Scan Slip</Text>
            </Pressable>
            <Pressable
              onPress={() => openNewEntry({ type: "transfer" })}
              className="flex-1 flex-row items-center justify-center gap-2 py-2.5 rounded-xl bg-surface-elevated border border-border"
            >
              <MaterialCommunityIcons name="swap-horizontal" size={18} color={COLORS.accent} />
              <Text className="text-text font-semibold text-xs">Transfer</Text>
            </Pressable>
          </View>
        </View>

        {/* Accounts Group */}
        <View className="flex-row items-center justify-between mb-2.5 px-1">
          <Text className="text-text-muted text-xs uppercase tracking-wider font-semibold">
            Accounts
          </Text>
          <Text className="text-text-muted text-xs font-semibold">
            {formatMoney(regularTotal, settings.currency, {
              hideValue: settings.hideBalances,
            })}
          </Text>
        </View>
        {regularAccounts.map(renderCard)}

        {/* Savings Group */}
        <View className="flex-row items-center justify-between mt-4 mb-2.5 px-1">
          <Text className="text-text-muted text-xs uppercase tracking-wider font-semibold">
            Savings
          </Text>
          <Text className="text-text-muted text-xs font-semibold">
            {formatMoney(savingsTotal, settings.currency, {
              hideValue: settings.hideBalances,
            })}
          </Text>
        </View>
        {savingsAccounts.map(renderCard)}

        <Pressable
          onPress={() => setAddModalOpen(true)}
          className="mt-3 flex-row items-center justify-center gap-2 py-3.5 rounded-2xl border border-dashed border-border bg-surface/50"
        >
          <MaterialCommunityIcons name="plus" size={18} color={COLORS.accent} />
          <Text className="text-accent font-semibold text-sm">Add Account</Text>
        </Pressable>
      </ScrollView>

      {/* Floating Action Button */}
      <Pressable
        onPress={() => openNewEntry({ type: "expense" })}
        className="absolute bottom-6 right-5 w-14 h-14 rounded-2xl bg-accent items-center justify-center shadow-lg"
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
        <View className="flex-1 bg-black/70 items-center justify-center px-5">
          <View className="w-full max-w-md bg-surface rounded-2xl border border-border p-5">
            <Text className="text-text text-lg font-semibold mb-4">New Account</Text>
            <Text className="text-text-muted text-xs mb-1">Account Name</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="e.g. Commercial Bank"
              placeholderTextColor={COLORS.textMuted}
              className="bg-bg text-text rounded-xl px-3.5 py-2.5 border border-border mb-3"
            />
            <Text className="text-text-muted text-xs mb-1">Group</Text>
            <View className="flex-row gap-2 mb-3">
              {(["account", "savings"] as const).map((g) => (
                <Pressable
                  key={g}
                  onPress={() => setGroupType(g)}
                  className={`flex-1 py-2.5 rounded-xl border items-center ${
                    groupType === g
                      ? "bg-accent/20 border-accent"
                      : "bg-surface-elevated border-border"
                  }`}
                >
                  <Text
                    className={`text-sm font-medium capitalize ${
                      groupType === g ? "text-accent" : "text-text"
                    }`}
                  >
                    {g}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Text className="text-text-muted text-xs mb-1">
              Opening Balance ({settings.currency})
            </Text>
            <TextInput
              value={openingText}
              onChangeText={setOpeningText}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor={COLORS.textMuted}
              className="bg-bg text-text rounded-xl px-3.5 py-2.5 border border-border mb-4"
            />
            <View className="flex-row gap-2.5">
              <Pressable
                onPress={() => setAddModalOpen(false)}
                className="flex-1 py-3 rounded-xl bg-surface-elevated border border-border items-center"
              >
                <Text className="text-text-muted font-medium">Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleCreateAccount}
                className="flex-1 py-3 rounded-xl bg-accent items-center"
              >
                <Text className="text-bg font-semibold">Create</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
