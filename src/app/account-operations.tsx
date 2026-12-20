import { MaterialCommunityIcons } from "@expo/vector-icons";
import { FlashList } from "@shopify/flash-list";
import { router, useLocalSearchParams } from "expo-router";
import React, { useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { getRepository } from "../db/client";
import { computeIntervalRange } from "../domain/dates";
import { formatMoney } from "../domain/money";
import type { TransactionWithDetails } from "../domain/types";
import { useLedgerStore } from "../store/useLedgerStore";
import { useTheme } from "../ui/theme";
import { TimeIntervalBar } from "../ui/TimeIntervalPicker";

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

function parseDayHeading(isoDate: string): {
  dayNum: string;
  weekday: string;
  monthYear: string;
} {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return {
    dayNum: String(d),
    weekday: WEEKDAYS[dt.getUTCDay()] ?? "",
    monthYear: `${MONTHS_LONG[m - 1] ?? ""} ${y}`,
  };
}

type ListRow =
  | { kind: "header"; id: string; date: string; netMinor: number }
  | { kind: "tx"; id: string; tx: TransactionWithDetails };

export default function AccountOperationsScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ id?: string; categoryId?: string }>();
  const accounts = useLedgerStore((s) => s.accounts);
  const categories = useLedgerStore((s) => s.categories);
  const transactions = useLedgerStore((s) => s.transactions);
  const interval = useLedgerStore((s) => s.interval);
  const settings = useLedgerStore((s) => s.settings);
  const openNewEntry = useLedgerStore((s) => s.openNewEntry);
  const openEditEntry = useLedgerStore((s) => s.openEditEntry);

  const account = useMemo(
    () => (params.id ? accounts.find((a) => a.id === params.id) ?? null : null),
    [accounts, params.id],
  );

  const category = useMemo(
    () =>
      params.categoryId
        ? categories.find((c) => c.id === params.categoryId) ?? null
        : null,
    [categories, params.categoryId],
  );

  const categoryFamilyIds = useMemo(() => {
    if (!category) return new Set<string>();
    const set = new Set<string>([category.id]);
    for (const c of categories) {
      if (c.parentId === category.id) {
        set.add(c.id);
      }
    }
    return set;
  }, [category, categories]);

  const bounds = useMemo(
    () =>
      computeIntervalRange(
        interval.preset,
        interval.anchorDate,
        settings.paydayStartDay,
        interval.customStart,
        interval.customEnd,
      ),
    [interval, settings.paydayStartDay],
  );

  const accountTx = useMemo(() => {
    if (account) {
      return transactions.filter(
        (tx) => tx.accountId === account.id || tx.toAccountId === account.id,
      );
    }
    if (category) {
      return transactions.filter(
        (tx) => tx.categoryId !== null && categoryFamilyIds.has(tx.categoryId),
      );
    }
    return [];
  }, [transactions, account, category, categoryFamilyIds]);

  const categoryPeriodTotal = useMemo(() => {
    if (!category) return 0;
    return accountTx.reduce((sum, tx) => sum + tx.amountMinor, 0);
  }, [category, accountTx]);

  const summary = useMemo(() => {
    if (!account) {
      return {
        openingBalanceMinor: 0,
        closingBalanceMinor: 0,
        periodDeltaMinor: 0,
        operationCount: 0,
      };
    }
    return getRepository().getAccountPeriodSummary(account.id, {
      start: bounds.start,
      end: bounds.end,
    });
  }, [account, bounds.start, bounds.end, transactions]);

  const rows = useMemo<ListRow[]>(() => {
    if (!account && !category) return [];
    const grouped = new Map<string, TransactionWithDetails[]>();
    for (const tx of accountTx) {
      const list = grouped.get(tx.occurredAt) ?? [];
      list.push(tx);
      grouped.set(tx.occurredAt, list);
    }
    const flat: ListRow[] = [];
    for (const [date, items] of grouped.entries()) {
      const netMinor = items.reduce((sum, tx) => {
        if (tx.type === "income") return sum + tx.amountMinor;
        if (tx.type === "expense") return sum - tx.amountMinor;
        if (tx.type === "transfer" && account) {
          return tx.toAccountId === account.id
            ? sum + tx.amountMinor
            : sum - tx.amountMinor;
        }
        return sum;
      }, 0);
      flat.push({ kind: "header", id: `hdr_${date}`, date, netMinor });
      for (const tx of items) {
        flat.push({ kind: "tx", id: tx.id, tx });
      }
    }
    return flat;
  }, [accountTx, account, category]);

  const curr = account?.currency ?? settings.currency;
  const formatAmount = (minor: number, signed = false) =>
    formatMoney(minor, curr, {
      signed,
      hideValue: settings.hideBalances,
      showDecimals: false,
    });

  return (
    <SafeAreaView className="flex-1 bg-bg" edges={["top", "bottom"]}>
      {/* Header matching Screenshot 3 ("Filtered") */}
      <View className="flex-row items-center justify-between px-4 pt-3 pb-2">
        <Pressable
          onPress={() => router.back()}
          className="w-10 h-10 rounded-full items-center justify-center"
          accessibilityLabel="Go back"
        >
          <MaterialCommunityIcons name="arrow-left" size={24} color={colors.text} />
        </Pressable>
        <Text className="text-text text-xl font-medium">Filtered</Text>
        <View className="w-10" />
      </View>

      <TimeIntervalBar />

      <View className="flex-1 px-4 mt-1">
        <FlashList
          data={rows}
          keyExtractor={(item) => item.id}
          getItemType={(item) => item.kind}
          contentContainerStyle={{ paddingBottom: 96 }}
          ListHeaderComponent={
            account ? (
              <View className="gap-3 pt-1 pb-2">
                {/* Sum of operations for the period card */}
                <View className="bg-bg rounded-2xl p-4 border border-border">
                  <Text className="text-text-muted text-xs text-center mb-3">
                    Sum of operations for the period
                  </Text>
                  <View className="flex-row items-center gap-3.5">
                    <View
                      className="w-12 h-12 rounded-xl items-center justify-center"
                      style={{ backgroundColor: `${account.color ?? colors.accent}20` }}
                    >
                      <MaterialCommunityIcons
                        name={(account.icon ?? "wallet-outline") as keyof typeof MaterialCommunityIcons.glyphMap}
                        size={23}
                        color={account.color ?? colors.accent}
                      />
                    </View>
                    <View className="flex-1">
                      <Text className="text-text text-base font-medium">
                        {account.name}
                      </Text>
                      <Text className="text-text-muted text-xs mt-0.5">
                        Operations: {summary.operationCount}
                      </Text>
                    </View>
                    <Text
                      className="text-lg font-semibold"
                      style={{
                        color:
                          summary.periodDeltaMinor < 0
                            ? colors.expense
                            : summary.periodDeltaMinor > 0
                              ? colors.income
                              : colors.textMuted,
                      }}
                    >
                      {formatAmount(summary.periodDeltaMinor)}
                    </Text>
                  </View>
                </View>

                {/* Opening / Closing balance card */}
                <View className="flex-row bg-bg rounded-2xl p-4 border border-border">
                  <View className="flex-1 items-center">
                    <Text className="text-text-muted text-xs mb-1">
                      Opening balance
                    </Text>
                    <Text className="text-text-muted text-base font-semibold">
                      {formatAmount(summary.openingBalanceMinor)}
                    </Text>
                  </View>
                  <View className="w-px bg-border my-1" />
                  <View className="flex-1 items-center">
                    <Text className="text-text-muted text-xs mb-1">
                      Closing balance
                    </Text>
                    <Text
                      className="text-base font-semibold"
                      style={{
                        color:
                          summary.closingBalanceMinor < 0
                            ? colors.expense
                            : colors.income,
                      }}
                    >
                      {formatAmount(summary.closingBalanceMinor)}
                    </Text>
                  </View>
                </View>
              </View>
            ) : category ? (
              <View className="gap-3 pt-1 pb-2">
                <View className="bg-bg rounded-2xl p-4 border border-border">
                  <Text className="text-text-muted text-xs text-center mb-3">
                    Sum of operations for the period
                  </Text>
                  <View className="flex-row items-center gap-3.5">
                    <View
                      className="w-12 h-12 rounded-xl items-center justify-center"
                      style={{ backgroundColor: `${category.color}20` }}
                    >
                      <MaterialCommunityIcons
                        name={category.icon as keyof typeof MaterialCommunityIcons.glyphMap}
                        size={23}
                        color={category.color}
                      />
                    </View>
                    <View className="flex-1">
                      <Text className="text-text text-base font-medium">
                        {category.name}
                      </Text>
                      <Text className="text-text-muted text-xs mt-0.5">
                        Operations: {accountTx.length}
                      </Text>
                    </View>
                    <Text
                      className="text-lg font-semibold"
                      style={{
                        color:
                          category.kind === "income"
                            ? colors.income
                            : colors.expense,
                      }}
                    >
                      {formatAmount(categoryPeriodTotal)}
                    </Text>
                  </View>
                </View>
              </View>
            ) : null
          }
          renderItem={({ item }) => {
            if (item.kind === "header") {
              const h = parseDayHeading(item.date);
              return (
                <View className="flex-row items-center justify-between pt-5 pb-3 border-b border-border/70">
                  <View className="flex-row items-center gap-3">
                    <Text className="text-text text-2xl font-medium w-8">
                      {h.dayNum}
                    </Text>
                    <View>
                      <Text className="text-text text-xs font-medium">
                        {h.weekday}
                      </Text>
                      <Text className="text-text-muted text-xs">
                        {h.monthYear}
                      </Text>
                    </View>
                  </View>
                  <Text
                    className="text-base font-semibold"
                    style={{
                      color:
                        item.netMinor < 0
                          ? colors.expense
                          : item.netMinor > 0
                            ? colors.income
                            : colors.textMuted,
                    }}
                  >
                    {formatAmount(item.netMinor, true)}
                  </Text>
                </View>
              );
            }

            const tx = item.tx;
            const isTransfer = tx.type === "transfer";
            const isInboundTransfer =
              isTransfer && account && tx.toAccountId === account.id;
            const amountColor =
              tx.type === "income" || isInboundTransfer
                ? colors.income
                : colors.expense;

            return (
              <Pressable
                onPress={() => openEditEntry(tx)}
                className="flex-row items-start justify-between py-3.5"
              >
                <View className="flex-row items-start gap-3 flex-1 mr-2">
                  <View
                    className="w-11 h-11 rounded-xl items-center justify-center"
                    style={{
                      backgroundColor: isTransfer
                        ? `${colors.accent}20`
                        : `${tx.categoryColor ?? colors.accent}20`,
                    }}
                  >
                    <MaterialCommunityIcons
                      name={
                        isTransfer
                          ? "swap-horizontal"
                          : ((tx.categoryIcon ?? "tag-outline") as keyof typeof MaterialCommunityIcons.glyphMap)
                      }
                      size={21}
                      color={
                        isTransfer ? colors.accent : (tx.categoryColor ?? colors.accent)
                      }
                    />
                  </View>
                  <View className="flex-1">
                    <Text className="text-text text-base font-medium" numberOfLines={1}>
                      {isTransfer
                        ? `${tx.accountName} → ${tx.toAccountName ?? ""}`
                        : tx.parentCategoryName
                          ? `${tx.parentCategoryName} · ${tx.categoryName ?? ""}`
                          : (tx.categoryName ?? "Uncategorized")}
                    </Text>
                    <View className="flex-row items-center gap-1.5 mt-0.5">
                      <MaterialCommunityIcons
                        name="wallet-outline"
                        size={13}
                        color={colors.textMuted}
                      />
                      <Text className="text-text-muted text-xs" numberOfLines={1}>
                        {account?.name ?? tx.accountName}
                      </Text>
                    </View>
                    {tx.merchantNormalized || tx.comment ? (
                      <Text className="text-text-muted text-xs mt-1" numberOfLines={1}>
                        {[tx.merchantNormalized, tx.comment].filter(Boolean).join(" • ")}
                      </Text>
                    ) : null}
                  </View>
                </View>

                <Text className="text-base font-medium mt-1" style={{ color: amountColor }}>
                  {formatAmount(tx.amountMinor)}
                </Text>
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <View className="items-center justify-center py-16">
              <Text className="text-text-muted text-sm">
                No operations in this period
              </Text>
            </View>
          }
        />
      </View>

      {/* Floating "+ Add" pill button matching Screenshot 3 */}
      {account || category ? (
        <Pressable
          onPress={() =>
            account
              ? openNewEntry({ type: "expense", accountId: account.id })
              : category
                ? openNewEntry({ type: category.kind, categoryId: category.id })
                : undefined
          }
          className="absolute bottom-6 right-5 flex-row items-center gap-2 px-5 py-3.5 rounded-2xl shadow-lg"
          style={{ backgroundColor: colors.confirmBg }}
        >
          <MaterialCommunityIcons name="plus" size={20} color={colors.confirmText} />
          <Text style={{ color: colors.confirmText }} className="font-semibold text-sm">
            Add
          </Text>
        </Pressable>
      ) : null}
    </SafeAreaView>
  );
}
