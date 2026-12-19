import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import React, { useMemo, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { parseMajorInput } from "../domain/money";
import type { AccountGroupType } from "../domain/types";
import { useLedgerStore } from "../store/useLedgerStore";
import { useTheme } from "../ui/theme";

const CURRENCY_LABELS: Record<string, string> = {
  LKR: "Sri Lankan Rupee",
  USD: "US Dollar",
  EUR: "Euro",
  GBP: "British Pound",
  INR: "Indian Rupee",
  AUD: "Australian Dollar",
  SGD: "Singapore Dollar",
};

const ACCOUNT_ICONS = [
  "wallet-outline",
  "credit-card-outline",
  "cash",
  "bank-outline",
  "piggy-bank-outline",
  "auto-fix",
  "safe-square-outline",
  "gold",
] as const;

const ACCOUNT_COLORS = [
  "#34D399",
  "#3B82F6",
  "#A8C7FA",
  "#A78BFA",
  "#FBBF24",
  "#FB923C",
  "#F472B6",
  "#2DD4BF",
] as const;

export default function ChangeAccountScreen() {
  const { colors, themeVars } = useTheme();
  const params = useLocalSearchParams<{ id?: string; group?: string }>();
  const accounts = useLedgerStore((s) => s.accounts);
  const settings = useLedgerStore((s) => s.settings);
  const createAccount = useLedgerStore((s) => s.createAccount);
  const updateAccount = useLedgerStore((s) => s.updateAccount);
  const deleteAccount = useLedgerStore((s) => s.deleteAccount);
  const showToast = useLedgerStore((s) => s.showToast);

  const existing = useMemo(
    () => (params.id ? accounts.find((a) => a.id === params.id) ?? null : null),
    [accounts, params.id],
  );

  const initialGroup: AccountGroupType =
    existing?.groupType ?? (params.group === "savings" ? "savings" : "account");

  const [title, setTitle] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [groupType, setGroupType] = useState<AccountGroupType>(initialGroup);
  const [currency, setCurrency] = useState(existing?.currency ?? settings.currency);
  const [icon, setIcon] = useState(
    existing?.icon ?? (initialGroup === "savings" ? "auto-fix" : "wallet-outline"),
  );
  const [color, setColor] = useState(
    existing?.color ?? (initialGroup === "savings" ? "#A78BFA" : colors.income),
  );
  const [balanceText, setBalanceText] = useState(
    existing ? (existing.balanceMinor / 100).toFixed(2).replace(/\.00$/, "") : "0",
  );
  const [creditLimitText, setCreditLimitText] = useState(
    existing?.creditLimitMinor
      ? (existing.creditLimitMinor / 100).toFixed(2).replace(/\.00$/, "")
      : "0",
  );
  const [includeInOverall, setIncludeInOverall] = useState(
    (existing?.includeInOverall ?? 1) === 1,
  );

  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [currencyPickerOpen, setCurrencyPickerOpen] = useState(false);

  const handleSave = () => {
    if (!title.trim()) {
      showToast("Account title is required.", "error");
      return;
    }
    const targetBalanceMinor = balanceText.trim() ? parseMajorInput(balanceText) : 0;
    if (targetBalanceMinor === null) {
      showToast("Current balance must be a valid number.", "error");
      return;
    }
    const creditLimitMinor = creditLimitText.trim()
      ? parseMajorInput(creditLimitText)
      : 0;
    if (creditLimitMinor === null || creditLimitMinor < 0) {
      showToast("Credit limit must be a non-negative number.", "error");
      return;
    }

    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

    if (existing) {
      // Preserve derived-balance invariant: adjust opening_balance_minor by the delta
      const delta = targetBalanceMinor - existing.balanceMinor;
      const nextOpeningMinor = existing.openingBalanceMinor + delta;
      updateAccount(existing.id, {
        name: title.trim(),
        description: description.trim() || null,
        groupType,
        currency,
        icon,
        color,
        openingBalanceMinor: nextOpeningMinor,
        creditLimitMinor,
        includeInOverall: includeInOverall ? 1 : 0,
      });
    } else {
      createAccount({
        name: title.trim(),
        description: description.trim() || null,
        groupType,
        currency,
        icon,
        color,
        openingBalanceMinor: targetBalanceMinor,
        creditLimitMinor,
        includeInOverall: includeInOverall ? 1 : 0,
      });
    }
    router.back();
  };

  const handleArchive = () => {
    if (!existing) {
      return;
    }
    if (accounts.length <= 1) {
      showToast("At least one active account is required.", "warning");
      return;
    }
    Alert.alert(
      "Move to archive?",
      "Archived accounts are hidden from the Accounts tab, while past operations remain intact.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Move to archive",
          onPress: () => {
            updateAccount(existing.id, { archived: 1 });
            router.back();
          },
        },
      ],
    );
  };

  const handleDelete = () => {
    if (!existing) {
      return;
    }
    Alert.alert(
      "Delete account?",
      "Accounts with existing transactions must be archived instead.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            const ok = deleteAccount(existing.id);
            if (ok) {
              router.back();
            }
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-bg" edges={["top", "bottom"]}>
      {/* Header matching Screenshots 1 & 2 */}
      <View className="flex-row items-center justify-between px-4 pt-3 pb-4 border-b border-border/60">
        <Pressable
          onPress={() => router.back()}
          className="w-10 h-10 rounded-full items-center justify-center"
          accessibilityLabel="Go back"
        >
          <MaterialCommunityIcons name="arrow-left" size={24} color={colors.text} />
        </Pressable>
        <Text className="text-text text-xl font-medium">
          {existing ? "Change account" : "New account"}
        </Text>
        <View className="w-10" />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1"
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
          showsVerticalScrollIndicator={false}
        >
          {/* Title Card */}
          <View className="bg-bg rounded-2xl p-4 border border-border mb-4">
            <Text className="text-text text-base font-medium mb-3">Title</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="e.g. Cash"
              placeholderTextColor={colors.textMuted}
              className="bg-surface text-text text-base rounded-xl px-4 py-3 border border-border"
            />
          </View>

          {/* Icon Card */}
          <Pressable
            onPress={() => setIconPickerOpen(true)}
            className="flex-row items-center justify-between bg-bg rounded-2xl pl-4 border border-border overflow-hidden mb-4"
          >
            <Text className="text-text text-base font-medium py-4">Icon</Text>
            <View
              className="w-16 h-14 items-center justify-center"
              style={{ backgroundColor: `${color}22` }}
            >
              <MaterialCommunityIcons
                name={icon as keyof typeof MaterialCommunityIcons.glyphMap}
                size={24}
                color={color}
              />
            </View>
          </Pressable>

          {/* Description Card */}
          <View className="bg-bg rounded-2xl p-4 border border-border mb-4">
            <Text className="text-text text-base font-medium mb-2">Description</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder="Optional note (e.g. fix, salary card)"
              placeholderTextColor={colors.textMuted}
              className="text-accent text-sm py-1"
            />
          </View>

          {/* Account Type Card */}
          <View className="bg-bg rounded-2xl p-4 border border-border mb-4">
            <Text className="text-text text-base font-medium mb-3">Account type</Text>
            <View className="flex-row gap-2.5">
              {(
                [
                  ["account", "Regular", "credit-card-outline"],
                  ["savings", "Savings", "auto-fix"],
                ] as const
              ).map(([key, label, ic]) => {
                const active = groupType === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setGroupType(key);
                    }}
                    className={`flex-1 flex-row items-center justify-center gap-2 py-3 rounded-xl border ${
                      active
                        ? "bg-surface-active border-accent"
                        : "bg-surface border-border"
                    }`}
                  >
                    <MaterialCommunityIcons
                      name={ic}
                      size={18}
                      color={active ? colors.accent : colors.textMuted}
                    />
                    <Text
                      className={`text-sm font-medium ${
                        active ? "text-accent" : "text-text-muted"
                      }`}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Account Currency Card */}
          <Pressable
            onPress={() => setCurrencyPickerOpen(true)}
            className="bg-bg rounded-2xl p-4 border border-border mb-4"
          >
            <Text className="text-text text-base font-medium mb-1">
              Account currency
            </Text>
            <Text className="text-accent text-sm">
              {CURRENCY_LABELS[currency] ?? currency} ({currency})
            </Text>
          </Pressable>

          {/* Current Balance Card */}
          <View className="bg-bg rounded-2xl p-4 border border-border mb-4 flex-row items-center justify-between">
            <Text className="text-text text-base font-medium">Current balance</Text>
            <View className="flex-row items-center gap-1.5">
              <TextInput
                value={balanceText}
                onChangeText={setBalanceText}
                keyboardType="numbers-and-punctuation"
                placeholder="0"
                placeholderTextColor={colors.textMuted}
                className="text-income text-xl font-semibold text-right min-w-[90px] py-1"
              />
              <Text className="text-income text-xl font-semibold">{currency}</Text>
            </View>
          </View>

          {/* Credit Limit Card */}
          <View className="bg-bg rounded-2xl p-4 border border-border mb-4 flex-row items-center justify-between">
            <Text className="text-text text-base font-medium">Credit limit</Text>
            <View className="flex-row items-center gap-1.5">
              <TextInput
                value={creditLimitText}
                onChangeText={setCreditLimitText}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.textMuted}
                className="text-income text-xl font-semibold text-right min-w-[90px] py-1"
              />
              <Text className="text-income text-xl font-semibold">{currency}</Text>
            </View>
          </View>

          {/* Include in overall balance Switch Card */}
          <View className="bg-bg rounded-2xl p-4 border border-border mb-6 flex-row items-center justify-between">
            <View className="flex-1 pr-3">
              <Text className="text-text text-base font-medium">
                Include in overall balance
              </Text>
              <Text className="text-text-muted text-xs mt-1 leading-4">
                Include the account value in the total at the top of the application
              </Text>
            </View>
            <Switch
              value={includeInOverall}
              onValueChange={setIncludeInOverall}
              trackColor={{ false: colors.border, true: colors.accent }}
              thumbColor={colors.bg}
            />
          </View>

          {/* 3 Full-Width Pill Buttons (exact Screenshot 1 styling) */}
          <View className="gap-3">
            <Pressable
              onPress={handleSave}
              className="w-full py-4 rounded-full bg-accent items-center justify-center"
            >
              <Text className="text-bg font-bold text-base">Save</Text>
            </Pressable>

            {existing ? (
              <>
                <Pressable
                  onPress={handleArchive}
                  className="w-full py-4 rounded-full items-center justify-center"
                  style={{ backgroundColor: colors.archiveBtnBg }}
                >
                  <Text className="text-white font-semibold text-base">
                    Move to archive
                  </Text>
                </Pressable>

                <Pressable
                  onPress={handleDelete}
                  className="w-full py-4 rounded-full items-center justify-center"
                  style={{ backgroundColor: colors.deleteBtnBg }}
                >
                  <Text className="text-white font-bold text-base">Delete</Text>
                </Pressable>
              </>
            ) : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Icon & Color Picker Modal */}
      <Modal
        visible={iconPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setIconPickerOpen(false)}
      >
        <Pressable
          style={themeVars}
          className="flex-1 bg-black/75 items-center justify-center px-5"
          onPress={() => setIconPickerOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-surface rounded-3xl border border-border p-5"
          >
            <Text className="text-text text-lg font-semibold mb-4">
              Choose icon &amp; color
            </Text>
            <View className="flex-row flex-wrap gap-3 mb-4">
              {ACCOUNT_COLORS.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setColor(c)}
                  className="w-8 h-8 rounded-full"
                  style={{
                    backgroundColor: c,
                    borderWidth: color === c ? 3 : 0,
                    borderColor: colors.text,
                  }}
                />
              ))}
            </View>
            <View className="flex-row flex-wrap gap-2.5 mb-5">
              {ACCOUNT_ICONS.map((ic) => (
                <Pressable
                  key={ic}
                  onPress={() => setIcon(ic)}
                  className={`w-12 h-12 rounded-xl items-center justify-center border ${
                    icon === ic
                      ? "bg-surface-active border-accent"
                      : "bg-bg border-border"
                  }`}
                >
                  <MaterialCommunityIcons
                    name={ic}
                    size={22}
                    color={icon === ic ? color : colors.textMuted}
                  />
                </Pressable>
              ))}
            </View>
            <Pressable
              onPress={() => setIconPickerOpen(false)}
              className="py-3.5 rounded-full bg-accent items-center"
            >
              <Text className="text-bg font-bold text-sm">Done</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Currency Picker Modal */}
      <Modal
        visible={currencyPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCurrencyPickerOpen(false)}
      >
        <Pressable
          style={themeVars}
          className="flex-1 bg-black/75 items-center justify-center px-5"
          onPress={() => setCurrencyPickerOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-surface rounded-3xl border border-border p-5"
          >
            <Text className="text-text text-lg font-semibold mb-3">
              Account currency
            </Text>
            <View className="gap-2">
              {Object.entries(CURRENCY_LABELS).map(([code, label]) => (
                <Pressable
                  key={code}
                  onPress={() => {
                    setCurrency(code);
                    setCurrencyPickerOpen(false);
                  }}
                  className={`flex-row items-center justify-between px-4 py-3 rounded-xl border ${
                    currency === code
                      ? "bg-surface-active border-accent"
                      : "bg-bg border-border"
                  }`}
                >
                  <Text className="text-text text-sm font-medium">{label}</Text>
                  <Text className="text-accent text-xs font-bold">{code}</Text>
                </Pressable>
              ))}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
