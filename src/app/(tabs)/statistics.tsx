import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Rect } from "react-native-svg";
import { formatMoney } from "../../domain/money";
import type { CategoryKind } from "../../domain/types";
import { useLedgerStore } from "../../store/useLedgerStore";
import { OverallBalanceHeader } from "../../ui/OverallBalanceHeader";
import { COLORS } from "../../ui/theme";
import { TimeIntervalBar } from "../../ui/TimeIntervalPicker";

export default function StatisticsScreen() {
  const periodIncomeMinor = useLedgerStore((s) => s.periodIncomeMinor);
  const periodExpenseMinor = useLedgerStore((s) => s.periodExpenseMinor);
  const expenseStats = useLedgerStore((s) => s.expenseStats);
  const incomeStats = useLedgerStore((s) => s.incomeStats);
  const settings = useLedgerStore((s) => s.settings);

  const [kind, setKind] = useState<CategoryKind>("expense");
  const stats = kind === "expense" ? expenseStats : incomeStats;
  const activeTotal = kind === "expense" ? periodExpenseMinor : periodIncomeMinor;

  const formatAmount = (minor: number) =>
    formatMoney(minor, settings.currency, {
      hideValue: settings.hideBalances,
      showDecimals: false,
    });

  return (
    <SafeAreaView className="flex-1 bg-bg" edges={["top"]}>
      <OverallBalanceHeader />
      <TimeIntervalBar />

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Segmented Expenses / Incomes Summary Card */}
        <View className="flex-row bg-surface rounded-2xl p-1.5 border border-border/60 mb-5">
          <Pressable
            onPress={() => setKind("expense")}
            className={`flex-1 py-3 px-2 rounded-xl items-center ${
              kind === "expense" ? "bg-bg" : ""
            }`}
          >
            <Text
              className={`text-xs font-medium mb-1 ${
                kind === "expense" ? "text-text" : "text-text-muted"
              }`}
            >
              Expenses
            </Text>
            <Text className="text-expense text-lg font-semibold" numberOfLines={1}>
              {formatAmount(periodExpenseMinor)}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setKind("income")}
            className={`flex-1 py-3 px-2 rounded-xl items-center ${
              kind === "income" ? "bg-bg" : ""
            }`}
          >
            <Text
              className={`text-xs font-medium mb-1 ${
                kind === "income" ? "text-text" : "text-text-muted"
              }`}
            >
              Incomes
            </Text>
            <Text className="text-income text-lg font-semibold" numberOfLines={1}>
              {formatAmount(periodIncomeMinor)}
            </Text>
          </Pressable>
        </View>

        {/* Ranked Category Rows with Pill-Style SVG Progress Tracks */}
        <View className="flex-row items-center justify-between mb-3 px-1">
          <Text className="text-text text-base font-medium">
            {kind === "expense" ? "Spending breakdown" : "Income breakdown"}
          </Text>
          <Text className="text-text-muted text-xs font-semibold">
            {formatAmount(activeTotal)}
          </Text>
        </View>

        {stats.length === 0 ? (
          <View className="bg-bg rounded-2xl p-10 border border-border items-center">
            <View className="w-14 h-14 rounded-2xl bg-surface items-center justify-center border border-border mb-3">
              <MaterialCommunityIcons
                name="chart-box-outline"
                size={28}
                color={COLORS.textMuted}
              />
            </View>
            <Text className="text-text text-sm font-medium">
              No {kind} data in this period
            </Text>
          </View>
        ) : (
          <View className="gap-3">
            {stats.map((row) => {
              const pct = Math.min(100, Math.max(0, row.percentage));
              return (
                <View
                  key={row.categoryId}
                  className="bg-bg rounded-2xl p-4 border border-border"
                >
                  <View className="flex-row items-center justify-between mb-3">
                    <View className="flex-row items-center gap-3 flex-1">
                      <View
                        className="w-10 h-10 rounded-xl items-center justify-center"
                        style={{ backgroundColor: `${row.categoryColor}1E` }}
                      >
                        <MaterialCommunityIcons
                          name={row.categoryIcon as keyof typeof MaterialCommunityIcons.glyphMap}
                          size={20}
                          color={row.categoryColor}
                        />
                      </View>
                      <View className="flex-1">
                        <Text className="text-text text-sm font-medium" numberOfLines={1}>
                          {row.categoryName}
                        </Text>
                        <Text className="text-text-muted text-xs mt-0.5">
                          {row.txCount} {row.txCount === 1 ? "entry" : "entries"} •{" "}
                          {pct.toFixed(1)}%
                        </Text>
                      </View>
                    </View>
                    <Text
                      className="text-base font-semibold"
                      style={{ color: row.categoryColor }}
                    >
                      {formatAmount(row.totalMinor)}
                    </Text>
                  </View>

                  <Svg height={10} width="100%" viewBox="0 0 200 10">
                    <Rect
                      x={0}
                      y={0}
                      width={200}
                      height={10}
                      rx={5}
                      fill={COLORS.surfaceElevated}
                    />
                    <Rect
                      x={0}
                      y={0}
                      width={Math.max(8, (pct / 100) * 200)}
                      height={10}
                      rx={5}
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
