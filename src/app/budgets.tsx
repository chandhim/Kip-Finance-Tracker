import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, Rect } from "react-native-svg";
import { formatMoney, parseMajorInput } from "../domain/money";
import type { BudgetPeriod, BudgetWithProgress } from "../domain/types";
import { useLedgerStore } from "../store/useLedgerStore";
import { useTheme } from "../ui/theme";
import { TimeIntervalBar } from "../ui/TimeIntervalPicker";

const PERIOD_META: Record<
  BudgetPeriod,
  { label: string; badge: string }
> = {
  monthly: { label: "Monthly", badge: "30" },
  weekly: { label: "Weekly", badge: "7" },
  yearly: { label: "Yearly", badge: "365" },
};

const CURRENCY_LABELS: Record<string, string> = {
  LKR: "Sri Lankan Rupee",
  USD: "US Dollar",
  EUR: "Euro",
  GBP: "British Pound",
  INR: "Indian Rupee",
  AUD: "Australian Dollar",
  SGD: "Singapore Dollar",
};

function PeriodCalendarBadge({ text }: { text: string }) {
  return (
    <View className="w-9 h-9 rounded-lg border-2 border-text/85 items-center justify-center">
      <View className="w-full h-1.5 border-b border-text/70 mb-0.5" />
      <Text className="text-text text-[11px] font-bold leading-none">{text}</Text>
    </View>
  );
}

export default function BudgetsScreen() {
  const { colors } = useTheme();
  const budgets = useLedgerStore((s) => s.budgets);
  const categories = useLedgerStore((s) => s.categories);
  const settings = useLedgerStore((s) => s.settings);
  const createBudget = useLedgerStore((s) => s.createBudget);
  const updateBudget = useLedgerStore((s) => s.updateBudget);
  const deleteBudget = useLedgerStore((s) => s.deleteBudget);
  const showToast = useLedgerStore((s) => s.showToast);

  const expenseCategories = useMemo(
    () => categories.filter((c) => c.kind === "expense"),
    [categories],
  );

  const [mode, setMode] = useState<"list" | "editor">("list");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [period, setPeriod] = useState<BudgetPeriod>("monthly");
  const [selectedCatIds, setSelectedCatIds] = useState<string[]>([]);
  const [amountText, setAmountText] = useState("");
  const [currency, setCurrency] = useState(settings.currency);

  useEffect(() => {
    if (mode !== "editor") {
      return;
    }
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setMode("list");
      return true;
    });
    return () => sub.remove();
  }, [mode]);

  const openCreate = () => {
    setEditingId(null);
    setTitle("");
    setPeriod("monthly");
    setSelectedCatIds(expenseCategories.slice(0, 3).map((c) => c.id));
    setAmountText("");
    setCurrency(settings.currency);
    setMode("editor");
  };

  const openEdit = (budget: BudgetWithProgress) => {
    setEditingId(budget.id);
    setTitle(budget.title);
    setPeriod(budget.period);
    setSelectedCatIds(budget.categoryIds);
    setAmountText((budget.amountMinor / 100).toFixed(2).replace(/\.00$/, ""));
    setCurrency(budget.currency);
    setMode("editor");
  };

  const toggleCategory = (catId: string) => {
    void Haptics.selectionAsync();
    setSelectedCatIds((prev) =>
      prev.includes(catId) ? prev.filter((id) => id !== catId) : [...prev, catId],
    );
  };

  const handleSave = () => {
    if (!title.trim()) {
      showToast("Enter a budget title.", "error");
      return;
    }
    const parsedMinor = parseMajorInput(amountText);
    if (parsedMinor === null || parsedMinor <= 0) {
      showToast("Enter a budget amount greater than zero.", "error");
      return;
    }
    if (selectedCatIds.length === 0) {
      showToast("Select at least one expense category.", "error");
      return;
    }

    try {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      if (editingId) {
        updateBudget(editingId, {
          title: title.trim(),
          period,
          amountMinor: parsedMinor,
          currency,
          categoryIds: selectedCatIds,
        });
      } else {
        createBudget({
          title: title.trim(),
          period,
          amountMinor: parsedMinor,
          currency,
          categoryIds: selectedCatIds,
        });
      }
      setMode("list");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not save budget.", "error");
    }
  };

  const handleDelete = () => {
    if (!editingId) {
      return;
    }
    const targetId = editingId;
    Alert.alert("Delete budget?", "Your transactions will not be affected.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          deleteBudget(targetId);
          setMode("list");
        },
      },
    ]);
  };

  const formatAmount = (minor: number, curr: string) =>
    formatMoney(minor, curr, {
      hideValue: settings.hideBalances,
      showDecimals: false,
    });

  // ---------------------------------------------------------------------------
  // Create / Edit Budget View (matching Screenshots 7 & 8)
  // ---------------------------------------------------------------------------
  if (mode === "editor") {
    const allSelected =
      expenseCategories.length > 0 &&
      selectedCatIds.length === expenseCategories.length;

    return (
      <SafeAreaView className="flex-1 bg-bg" edges={["top", "bottom"]}>
        <View className="flex-row items-center justify-between px-4 pt-3 pb-4 border-b border-border/60">
          <Pressable
            onPress={() => setMode("list")}
            className="w-10 h-10 rounded-full items-center justify-center"
            accessibilityLabel="Back to budgets"
          >
            <MaterialCommunityIcons name="arrow-left" size={24} color={colors.text} />
          </Pressable>
          <Text className="text-text text-xl font-medium">
            {editingId ? "Edit budget" : "New budget"}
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
                placeholder="e.g. Monthly essentials"
                placeholderTextColor={colors.textMuted}
                className="bg-surface text-text text-base rounded-xl px-4 py-3 border border-border"
              />
            </View>

            {/* Time Period Card */}
            <View className="bg-bg rounded-2xl p-4 border border-border mb-4">
              <Text className="text-text text-base font-medium mb-3">Time period</Text>
              <View className="flex-row gap-2.5">
                {(["weekly", "monthly", "yearly"] as const).map((p) => {
                  const active = period === p;
                  return (
                    <Pressable
                      key={p}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setPeriod(p);
                      }}
                      className={`flex-1 py-3 px-2 rounded-2xl border items-center gap-1.5 ${
                        active
                          ? "bg-surface-active border-accent"
                          : "bg-surface border-border"
                      }`}
                    >
                      <PeriodCalendarBadge text={PERIOD_META[p].badge} />
                      <Text
                        className={`text-xs font-semibold ${
                          active ? "text-accent" : "text-text"
                        }`}
                      >
                        {PERIOD_META[p].label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Categories Card */}
            <View className="bg-bg rounded-2xl p-4 border border-border mb-4">
              <View className="flex-row items-center justify-between mb-3">
                <Text className="text-text text-base font-medium">Categories</Text>
                <Pressable
                  onPress={() => {
                    void Haptics.selectionAsync();
                    setSelectedCatIds(
                      allSelected ? [] : expenseCategories.map((c) => c.id),
                    );
                  }}
                >
                  <Text className="text-accent text-xs font-semibold">
                    {allSelected ? "Clear all" : "Select all"}
                  </Text>
                </Pressable>
              </View>

              <View className="gap-3">
                {expenseCategories.map((cat) => {
                  const selected = selectedCatIds.includes(cat.id);
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => toggleCategory(cat.id)}
                      className="flex-row items-center gap-3.5 py-1"
                    >
                      <View
                        className="w-11 h-11 rounded-xl items-center justify-center"
                        style={{ backgroundColor: `${cat.color}20` }}
                      >
                        <MaterialCommunityIcons
                          name={cat.icon as keyof typeof MaterialCommunityIcons.glyphMap}
                          size={21}
                          color={cat.color}
                        />
                      </View>
                      <View className="flex-1">
                        <Text className="text-text text-base font-medium">
                          {cat.name}
                        </Text>
                        <Text className="text-accent/80 text-xs">
                          {selected ? "(Entirely)" : "Not included"}
                        </Text>
                      </View>
                      <MaterialCommunityIcons
                        name={
                          selected
                            ? "checkbox-marked-circle"
                            : "checkbox-blank-circle-outline"
                        }
                        size={23}
                        color={selected ? colors.accent : colors.border}
                      />
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Budget Currency Card */}
            <View className="bg-bg rounded-2xl p-4 border border-border mb-4">
              <Text className="text-text text-base font-medium mb-1">
                Budget currency
              </Text>
              <Text className="text-accent text-sm">
                {CURRENCY_LABELS[currency] ?? currency} ({currency})
              </Text>
            </View>

            {/* Budget Limit Amount Card */}
            <View className="bg-bg rounded-2xl p-4 border border-border mb-6 flex-row items-center justify-between">
              <Text className="text-text text-base font-medium">Budget</Text>
              <View className="flex-row items-center gap-1.5">
                <TextInput
                  value={amountText}
                  onChangeText={setAmountText}
                  keyboardType="decimal-pad"
                  placeholder="8,000"
                  placeholderTextColor={colors.textMuted}
                  className="text-accent text-xl font-semibold text-right min-w-[100px] py-1"
                />
                <Text className="text-accent text-xl font-semibold">{currency}</Text>
              </View>
            </View>

            {/* Save & Delete Pill Buttons (exact Screenshot 7 styling) */}
            <View className="gap-3">
              <Pressable
                onPress={handleSave}
                className="w-full py-4 rounded-full bg-accent items-center justify-center"
              >
                <Text className="text-bg font-bold text-base">Save</Text>
              </Pressable>

              {editingId ? (
                <Pressable
                  onPress={handleDelete}
                  className="w-full py-4 rounded-full items-center justify-center"
                  style={{ backgroundColor: colors.deleteBtnBg }}
                >
                  <Text className="text-white font-bold text-base">Delete</Text>
                </Pressable>
              ) : null}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  // ---------------------------------------------------------------------------
  // Budgets List View (matching Screenshot 6)
  // ---------------------------------------------------------------------------
  const groupedByPeriod = (["monthly", "weekly", "yearly"] as const)
    .map((p) => ({
      period: p,
      items: budgets.filter((b) => b.period === p),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <SafeAreaView className="flex-1 bg-bg" edges={["top", "bottom"]}>
      <View className="flex-row items-center justify-between px-4 pt-3 pb-3">
        <Pressable
          onPress={() => router.back()}
          className="w-10 h-10 rounded-full items-center justify-center"
          accessibilityLabel="Go back"
        >
          <MaterialCommunityIcons name="arrow-left" size={24} color={colors.text} />
        </Pressable>
        <Text className="text-text text-xl font-medium">Budgets</Text>
        <Pressable
          onPress={openCreate}
          className="w-10 h-10 rounded-full items-center justify-center"
          accessibilityLabel="Create budget"
        >
          <MaterialCommunityIcons name="plus" size={26} color={colors.text} />
        </Pressable>
      </View>

      <TimeIntervalBar />

      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
        showsVerticalScrollIndicator={false}
      >
        {groupedByPeriod.length === 0 ? (
          <View className="items-center justify-center py-20 px-6">
            <View className="w-16 h-16 rounded-2xl bg-surface border border-border items-center justify-center mb-4">
              <MaterialCommunityIcons
                name="piggy-bank-outline"
                size={32}
                color={colors.accent}
              />
            </View>
            <Text className="text-text text-lg font-semibold mb-1.5">
              No budgets yet
            </Text>
            <Text className="text-text-muted text-sm text-center mb-6 leading-5">
              Set weekly, monthly, or yearly spending limits across your categories and track them automatically.
            </Text>
            <Pressable
              onPress={openCreate}
              className="px-7 py-3.5 rounded-full bg-accent"
            >
              <Text className="text-bg font-bold text-sm">Create budget</Text>
            </Pressable>
          </View>
        ) : (
          groupedByPeriod.map((group) => {
            const groupSpent = group.items.reduce((s, b) => s + b.spentMinor, 0);
            const groupLimit = group.items.reduce((s, b) => s + b.amountMinor, 0);
            const groupRemaining = groupLimit - groupSpent;
            const periodLabel = group.items[0]?.periodLabel ?? "";
            const curr = group.items[0]?.currency ?? settings.currency;

            return (
              <View key={group.period} className="mb-6">
                {/* Period Group Header matching Screenshot 6 */}
                <View className="flex-row items-center justify-between mb-3 px-1">
                  <View className="flex-row items-center gap-3">
                    <PeriodCalendarBadge text={PERIOD_META[group.period].badge} />
                    <View>
                      <Text className="text-text text-base font-semibold">
                        {PERIOD_META[group.period].label}
                      </Text>
                      <Text className="text-text-muted text-xs">{periodLabel}</Text>
                    </View>
                  </View>
                  <View className="items-end">
                    <Text className="text-text text-xs font-medium">
                      {formatAmount(groupSpent, curr)} / {formatAmount(groupLimit, curr)}
                    </Text>
                    <Text
                      className="text-base font-semibold mt-0.5"
                      style={{
                        color: groupRemaining < 0 ? colors.expense : colors.income,
                      }}
                    >
                      {formatAmount(groupRemaining, curr)}
                    </Text>
                  </View>
                </View>

                {/* Budget Cards */}
                <View className="gap-3">
                  {group.items.map((budget) => {
                    const pct = Math.min(100, Math.max(0, budget.percentage));
                    const fillWidth = pct > 0 ? Math.max(12, (pct / 100) * 200) : 0;
                    const barColor = budget.isOverBudget
                      ? colors.expense
                      : pct >= 85
                        ? colors.warning
                        : colors.income;

                    return (
                      <Pressable
                        key={budget.id}
                        onPress={() => openEdit(budget)}
                        className="bg-bg rounded-2xl p-4 border border-border"
                      >
                        <Text className="text-text text-lg font-semibold mb-3">
                          {budget.title}
                        </Text>

                        {/* Row of colored square category icon badges (exact Screenshot 6) */}
                        <View className="flex-row flex-wrap gap-2 mb-3.5">
                          {budget.categories.map((cat) => (
                            <View
                              key={cat.id}
                              className="w-8 h-8 rounded-lg items-center justify-center"
                              style={{ backgroundColor: `${cat.color}22` }}
                            >
                              <MaterialCommunityIcons
                                name={cat.icon as keyof typeof MaterialCommunityIcons.glyphMap}
                                size={17}
                                color={cat.color}
                              />
                            </View>
                          ))}
                        </View>

                        <Text className="text-text text-xs font-medium mb-2">
                          {formatAmount(budget.spentMinor, budget.currency)} /{" "}
                          {formatAmount(budget.amountMinor, budget.currency)}
                        </Text>

                        {/* Thick Pill SVG Progress Bar matching Screenshot 6 */}
                        <Svg height={14} width="100%" viewBox="0 0 200 14">
                          <Rect
                            x={0}
                            y={1}
                            width={200}
                            height={12}
                            rx={6}
                            fill={colors.trackMuted}
                          />
                          {fillWidth > 0 ? (
                            <Rect
                              x={0}
                              y={1}
                              width={fillWidth}
                              height={12}
                              rx={6}
                              fill={barColor}
                            />
                          ) : null}
                          <Circle
                            cx={194}
                            cy={7}
                            r={2.3}
                            fill={budget.isOverBudget ? colors.expense : colors.income}
                          />
                        </Svg>

                        <View className="items-end mt-2.5">
                          <Text
                            className="text-base font-semibold"
                            style={{
                              color: budget.isOverBudget ? colors.expense : colors.income,
                            }}
                          >
                            {budget.isOverBudget
                              ? `Over by ${formatAmount(
                                  Math.abs(budget.remainingMinor),
                                  budget.currency,
                                )}`
                              : formatAmount(budget.remainingMinor, budget.currency)}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
