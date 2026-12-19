import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Rect } from "react-native-svg";
import { formatMoney } from "../../domain/money";
import type { CategoryKind } from "../../domain/types";
import { useLedgerStore } from "../../store/useLedgerStore";
import { COLORS } from "../../ui/theme";
import { TimeIntervalBar } from "../../ui/TimeIntervalPicker";

export default function StatisticsScreen() {
  const netBalanceMinor = useLedgerStore((s) => s.netBalanceMinor);
  const periodIncomeMinor = useLedgerStore((s) => s.periodIncomeMinor);
  const periodExpenseMinor = useLedgerStore((s) => s.periodExpenseMinor);
  const expenseStats = useLedgerStore((s) => s.expenseStats);
  const incomeStats = useLedgerStore((s) => s.incomeStats);
  const settings = useLedgerStore((s) => s.settings);
  const updateSettings = useLedgerStore((s) => s.updateSettings);

  const [kind, setKind] = useState<CategoryKind>("expense");
  const stats = kind === "expense" ? expenseStats : incomeStats;
  const activeTotal = kind === "expense" ? periodExpenseMinor : periodIncomeMinor;

  return (
    <SafeAreaView className="flex-1 bg-bg" edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <View className="flex-row items-center justify-between mb-3">
          <Text className="text-text text-xl font-bold">Statistics</Text>
          <Pressable
            onPress={() => void updateSettings({ hideBalances: !settings.hideBalances })}
            className="p-2 rounded-xl bg-surface border border-border"
          >
            <MaterialCommunityIcons
              name={settings.hideBalances ? "eye-off-outline" : "eye-outline"}
              size={18}
              color={COLORS.textMuted}
            />
          </Pressable>
        </View>

        {/* Overall Balance Card */}
        <View className="bg-surface rounded-2xl p-4 border border-border mb-3">
          <Text className="text-text-muted text-xs uppercase tracking-wider mb-1">
            Overall Balance
          </Text>
          <Text className="text-text text-2xl font-bold mb-3">
            {formatMoney(netBalanceMinor, settings.currency, {
              hideValue: settings.hideBalances,
            })}
          </Text>

          <View className="flex-row gap-3">
            <View className="flex-1 bg-bg rounded-xl p-3 border border-border">
              <Text className="text-text-muted text-[11px] mb-0.5">Period Income</Text>
              <Text className="text-income text-sm font-bold">
                +
                {formatMoney(periodIncomeMinor, settings.currency, {
                  hideValue: settings.hideBalances,
                })}
              </Text>
            </View>
            <View className="flex-1 bg-bg rounded-xl p-3 border border-border">
              <Text className="text-text-muted text-[11px] mb-0.5">Period Expense</Text>
              <Text className="text-expense text-sm font-bold">
                -
                {formatMoney(periodExpenseMinor, settings.currency, {
                  hideValue: settings.hideBalances,
                })}
              </Text>
            </View>
          </View>
        </View>

        {/* Time Interval Stepper */}
        <View className="mb-4">
          <TimeIntervalBar />
        </View>

        {/* Expense / Income Breakdown Toggle */}
        <View className="flex-row bg-surface rounded-xl p-1 border border-border mb-4">
          {(["expense", "income"] as const).map((k) => {
            const active = kind === k;
            return (
              <Pressable
                key={k}
                onPress={() => setKind(k)}
                className={`flex-1 py-2.5 rounded-lg items-center ${
                  active
                    ? k === "expense"
                      ? "bg-expense/20"
                      : "bg-income/20"
                    : ""
                }`}
              >
                <Text
                  className={`text-sm font-semibold capitalize ${
                    active
                      ? k === "expense"
                        ? "text-expense"
                        : "text-income"
                      : "text-text-muted"
                  }`}
                >
                  {k}s
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Ranked Category Rows with SVG Progress Bars */}
        <View className="flex-row items-center justify-between mb-2 px-1">
          <Text className="text-text-muted text-xs uppercase tracking-wider font-semibold">
            By Category
          </Text>
          <Text className="text-text text-xs font-semibold">
            Total:{" "}
            {formatMoney(activeTotal, settings.currency, {
              hideValue: settings.hideBalances,
            })}
          </Text>
        </View>

        {stats.length === 0 ? (
          <View className="bg-surface rounded-2xl p-8 border border-border items-center">
            <MaterialCommunityIcons
              name="chart-bar"
              size={36}
              color={COLORS.border}
            />
            <Text className="text-text-muted text-sm mt-2">
              No {kind} entries in this period
            </Text>
          </View>
        ) : (
          <View className="gap-2.5">
            {stats.map((row) => {
              const pct = Math.min(100, Math.max(0, row.percentage));
              return (
                <View
                  key={row.categoryId}
                  className="bg-surface rounded-2xl p-3.5 border border-border"
                >
                  <View className="flex-row items-center justify-between mb-2">
                    <View className="flex-row items-center gap-2.5 flex-1">
                      <View
                        className="w-8 h-8 rounded-lg items-center justify-center"
                        style={{ backgroundColor: `${row.categoryColor}24` }}
                      >
                        <MaterialCommunityIcons
                          name={row.categoryIcon as keyof typeof MaterialCommunityIcons.glyphMap}
                          size={17}
                          color={row.categoryColor}
                        />
                      </View>
                      <View>
                        <Text className="text-text text-sm font-semibold">
                          {row.categoryName}
                        </Text>
                        <Text className="text-text-muted text-[11px]">
                          {row.txCount} {row.txCount === 1 ? "entry" : "entries"} •{" "}
                          {pct.toFixed(1)}%
                        </Text>
                      </View>
                    </View>
                    <Text className="text-text text-sm font-bold">
                      {formatMoney(row.totalMinor, settings.currency, {
                        hideValue: settings.hideBalances,
                      })}
                    </Text>
                  </View>

                  <Svg height={8} width="100%" viewBox="0 0 200 8">
                    <Rect
                      x={0}
                      y={0}
                      width={200}
                      height={8}
                      rx={4}
                      fill={COLORS.surfaceElevated}
                    />
                    <Rect
                      x={0}
                      y={0}
                      width={Math.max(4, (pct / 100) * 200)}
                      height={8}
                      rx={4}
                      fill={row.categoryColor}
                    />
                  </Svg>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
