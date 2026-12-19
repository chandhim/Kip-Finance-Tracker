import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, G, Rect } from "react-native-svg";
import { formatMoney } from "../../domain/money";
import type { CategoryKind, CategoryStatRow } from "../../domain/types";
import { useLedgerStore } from "../../store/useLedgerStore";
import { OverallBalanceHeader } from "../../ui/OverallBalanceHeader";
import { COLORS } from "../../ui/theme";
import { TimeIntervalBar } from "../../ui/TimeIntervalPicker";

type StatsSubTab = "categories" | "cashflow";

function DonutChart({
  stats,
  totalLabel,
  centerSubtitle,
  selectedCategoryId,
}: {
  stats: readonly CategoryStatRow[];
  totalLabel: string;
  centerSubtitle: string;
  selectedCategoryId: string | null;
}) {
  const size = 196;
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativePct = 0;

  return (
    <View className="items-center justify-center my-2">
      <View className="relative items-center justify-center" style={{ width: size, height: size }}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <G rotation={-90} origin={`${size / 2}, ${size / 2}`}>
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={COLORS.surfaceElevated}
              strokeWidth={strokeWidth}
              fill="transparent"
            />
            {stats.map((row) => {
              const frac = Math.max(0, Math.min(1, row.percentage / 100));
              const gap = stats.length > 1 ? 3 : 0;
              const segLen = Math.max(0, frac * circumference - gap);
              const offset = circumference * (1 - cumulativePct);
              cumulativePct += frac;
              const isDimmed =
                selectedCategoryId !== null && selectedCategoryId !== row.categoryId;

              return (
                <Circle
                  key={row.categoryId}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  stroke={row.categoryColor}
                  strokeOpacity={isDimmed ? 0.25 : 1}
                  strokeWidth={
                    selectedCategoryId === row.categoryId
                      ? strokeWidth + 3
                      : strokeWidth
                  }
                  strokeDasharray={`${segLen} ${circumference - segLen}`}
                  strokeDashoffset={offset}
                  strokeLinecap="butt"
                  fill="transparent"
                />
              );
            })}
          </G>
        </Svg>

        <View className="absolute items-center justify-center px-6">
          <Text className="text-text-muted text-xs font-medium" numberOfLines={1}>
            {centerSubtitle}
          </Text>
          <Text
            className="text-text text-lg font-bold mt-0.5 text-center"
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {totalLabel}
          </Text>
        </View>
      </View>
    </View>
  );
}

export default function StatisticsScreen() {
  const periodIncomeMinor = useLedgerStore((s) => s.periodIncomeMinor);
  const periodExpenseMinor = useLedgerStore((s) => s.periodExpenseMinor);
  const expenseStats = useLedgerStore((s) => s.expenseStats);
  const incomeStats = useLedgerStore((s) => s.incomeStats);
  const cashFlowSeries = useLedgerStore((s) => s.cashFlowSeries);
  const topExpenseMerchants = useLedgerStore((s) => s.topExpenseMerchants);
  const transactions = useLedgerStore((s) => s.transactions);
  const settings = useLedgerStore((s) => s.settings);

  const [subTab, setSubTab] = useState<StatsSubTab>("categories");
  const [kind, setKind] = useState<CategoryKind>("expense");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

  const stats = kind === "expense" ? expenseStats : incomeStats;
  const activeTotal = kind === "expense" ? periodExpenseMinor : periodIncomeMinor;
  const periodNetMinor = periodIncomeMinor - periodExpenseMinor;
  const selectedStat = stats.find((s) => s.categoryId === selectedCategoryId) ?? null;

  const scannedCount = transactions.filter(
    (t) => t.source !== "manual" || Boolean(t.attachmentUri),
  ).length;
  const manualCount = transactions.length - scannedCount;

  const formatAmount = (minor: number) =>
    formatMoney(minor, settings.currency, {
      hideValue: settings.hideBalances,
      showDecimals: false,
    });

  const maxBarMinor = Math.max(
    1,
    ...cashFlowSeries.flatMap((p) => [p.incomeMinor, p.expenseMinor]),
  );

  return (
    <SafeAreaView className="flex-1 bg-bg" edges={["top"]}>
      <OverallBalanceHeader />

      {/* Underline Sub-Tabs matching Accounts | Total pattern */}
      <View className="flex-row border-b border-border">
        {(
          [
            ["categories", "Structure"],
            ["cashflow", "Cash Flow"],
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

      <TimeIntervalBar />

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        {subTab === "categories" ? (
          <>
            {/* Segmented Expenses / Incomes Switcher with Live Totals */}
            <View className="flex-row bg-surface rounded-2xl p-1.5 border border-border/60 mb-4">
              <Pressable
                onPress={() => {
                  setKind("expense");
                  setSelectedCategoryId(null);
                }}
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
                onPress={() => {
                  setKind("income");
                  setSelectedCategoryId(null);
                }}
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

            {/* Donut Chart Card + Category Icon Chips (Screenshot 6 badge style) */}
            <View className="bg-bg rounded-2xl p-4 border border-border mb-4">
              <DonutChart
                stats={stats}
                totalLabel={
                  selectedStat
                    ? formatAmount(selectedStat.totalMinor)
                    : formatAmount(activeTotal)
                }
                centerSubtitle={
                  selectedStat
                    ? `${selectedStat.categoryName} (${selectedStat.percentage.toFixed(1)}%)`
                    : kind === "expense"
                      ? "Total expenses"
                      : "Total incomes"
                }
                selectedCategoryId={selectedCategoryId}
              />

              {stats.length > 0 ? (
                <View className="flex-row flex-wrap justify-center gap-2 mt-3">
                  {stats.map((row) => {
                    const active = selectedCategoryId === row.categoryId;
                    return (
                      <Pressable
                        key={row.categoryId}
                        onPress={() =>
                          setSelectedCategoryId(active ? null : row.categoryId)
                        }
                        className={`flex-row items-center gap-1.5 px-2.5 py-1.5 rounded-xl border ${
                          active
                            ? "bg-surface-active border-accent"
                            : "bg-surface border-border/60"
                        }`}
                      >
                        <View
                          className="w-6 h-6 rounded-lg items-center justify-center"
                          style={{ backgroundColor: `${row.categoryColor}22` }}
                        >
                          <MaterialCommunityIcons
                            name={row.categoryIcon as keyof typeof MaterialCommunityIcons.glyphMap}
                            size={14}
                            color={row.categoryColor}
                          />
                        </View>
                        <Text className="text-text text-xs font-medium">
                          {row.categoryName}
                        </Text>
                        <Text
                          className="text-[11px] font-semibold"
                          style={{ color: row.categoryColor }}
                        >
                          {Math.round(row.percentage)}%
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>

            {/* Ranked Category Rows with Pill SVG Progress Bars (Screenshot 6 style) */}
            <View className="flex-row items-center justify-between mb-3 px-1">
              <Text className="text-text text-base font-medium">
                By category
              </Text>
              <Text className="text-text-muted text-xs font-semibold">
                {stats.length} {stats.length === 1 ? "category" : "categories"}
              </Text>
            </View>

            {stats.length === 0 ? (
              <View className="bg-bg rounded-2xl p-8 border border-border items-center">
                <MaterialCommunityIcons
                  name="chart-donut"
                  size={34}
                  color={COLORS.border}
                />
                <Text className="text-text-muted text-sm mt-2">
                  No {kind} entries in this period
                </Text>
              </View>
            ) : (
              <View className="gap-3">
                {stats.map((row) => {
                  const pct = Math.min(100, Math.max(0, row.percentage));
                  const fillWidth = Math.max(10, (pct / 100) * 200);
                  const isSelected = selectedCategoryId === row.categoryId;

                  return (
                    <Pressable
                      key={row.categoryId}
                      onPress={() =>
                        setSelectedCategoryId(isSelected ? null : row.categoryId)
                      }
                      className={`rounded-2xl p-4 border ${
                        isSelected
                          ? "bg-surface-active/30 border-accent"
                          : "bg-bg border-border"
                      }`}
                    >
                      <View className="flex-row items-center justify-between mb-3">
                        <View className="flex-row items-center gap-3 flex-1">
                          <View
                            className="w-10 h-10 rounded-xl items-center justify-center"
                            style={{ backgroundColor: `${row.categoryColor}20` }}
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

                      <Svg height={12} width="100%" viewBox="0 0 200 12">
                        <Rect
                          x={0}
                          y={1}
                          width={200}
                          height={10}
                          rx={5}
                          fill={COLORS.surfaceElevated}
                        />
                        <Rect
                          x={0}
                          y={1}
                          width={fillWidth}
                          height={10}
                          rx={5}
                          fill={row.categoryColor}
                        />
                        <Circle
                          cx={Math.min(195, Math.max(5, fillWidth - 5))}
                          cy={6}
                          r={2.2}
                          fill={COLORS.bg}
                        />
                      </Svg>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </>
        ) : (
          <>
            {/* Period Net Cash Flow Card (matching Screenshot 15 Total card style) */}
            <View className="rounded-2xl border border-border overflow-hidden bg-bg mb-5">
              <View className="p-4 gap-3">
                <View className="flex-row items-center justify-between">
                  <View className="flex-row items-center gap-2">
                    <View className="w-2.5 h-2.5 rounded-full bg-income" />
                    <Text className="text-text text-base">Incomes</Text>
                  </View>
                  <Text className="text-income text-base font-semibold">
                    +{formatAmount(periodIncomeMinor)}
                  </Text>
                </View>

                <View className="flex-row items-center justify-between">
                  <View className="flex-row items-center gap-2">
                    <View className="w-2.5 h-2.5 rounded-full bg-expense" />
                    <Text className="text-text text-base">Expenses</Text>
                  </View>
                  <Text className="text-expense text-base font-semibold">
                    −{formatAmount(periodExpenseMinor)}
                  </Text>
                </View>
              </View>

              <View
                className="py-3.5 items-center border-t"
                style={{
                  backgroundColor:
                    periodNetMinor < 0
                      ? "rgba(248, 113, 113, 0.12)"
                      : "rgba(52, 211, 153, 0.12)",
                  borderTopColor:
                    periodNetMinor < 0
                      ? "rgba(248, 113, 113, 0.35)"
                      : "rgba(52, 211, 153, 0.35)",
                }}
              >
                <Text
                  className="text-lg font-semibold"
                  style={{
                    color: periodNetMinor < 0 ? COLORS.expense : COLORS.income,
                  }}
                >
                  {formatMoney(periodNetMinor, settings.currency, {
                    signed: true,
                    hideValue: settings.hideBalances,
                    showDecimals: false,
                  })}
                </Text>
              </View>
            </View>

            {/* Income vs Expense SVG Bar Chart */}
            <View className="bg-bg rounded-2xl p-4 border border-border mb-5">
              <View className="flex-row items-center justify-between mb-3">
                <Text className="text-text text-base font-medium">
                  Income vs Expense
                </Text>
                <View className="flex-row items-center gap-3">
                  <View className="flex-row items-center gap-1">
                    <View className="w-2.5 h-2.5 rounded-sm bg-income" />
                    <Text className="text-text-muted text-[11px]">In</Text>
                  </View>
                  <View className="flex-row items-center gap-1">
                    <View className="w-2.5 h-2.5 rounded-sm bg-expense" />
                    <Text className="text-text-muted text-[11px]">Out</Text>
                  </View>
                </View>
              </View>

              {cashFlowSeries.length === 0 ? (
                <Text className="text-text-muted text-xs text-center py-6">
                  No activity to chart in this period
                </Text>
              ) : (
                <View>
                  <Svg height={120} width="100%" viewBox="0 0 280 120">
                    {cashFlowSeries.map((pt, idx) => {
                      const slotW = 280 / Math.max(1, cashFlowSeries.length);
                      const barW = Math.min(14, Math.max(5, slotW * 0.32));
                      const cx = idx * slotW + slotW / 2;
                      const inH = Math.max(
                        pt.incomeMinor > 0 ? 4 : 0,
                        (pt.incomeMinor / maxBarMinor) * 100,
                      );
                      const outH = Math.max(
                        pt.expenseMinor > 0 ? 4 : 0,
                        (pt.expenseMinor / maxBarMinor) * 100,
                      );
                      return (
                        <G key={pt.bucket}>
                          <Rect
                            x={cx - barW - 1.5}
                            y={112 - inH}
                            width={barW}
                            height={inH}
                            rx={3}
                            fill={COLORS.income}
                          />
                          <Rect
                            x={cx + 1.5}
                            y={112 - outH}
                            width={barW}
                            height={outH}
                            rx={3}
                            fill={COLORS.expense}
                          />
                        </G>
                      );
                    })}
                  </Svg>
                  <View className="flex-row justify-between px-1 mt-1">
                    {cashFlowSeries.map((pt) => (
                      <Text
                        key={pt.bucket}
                        className="text-text-muted text-[10px] text-center flex-1"
                        numberOfLines={1}
                      >
                        {pt.bucket.slice(-5)}
                      </Text>
                    ))}
                  </View>
                </View>
              )}
            </View>

            {/* Capture Source Split (SlipLedger AI vs Manual) */}
            <View className="bg-bg rounded-2xl p-4 border border-border mb-5">
              <Text className="text-text text-base font-medium mb-3">
                Entry Source
              </Text>
              <View className="flex-row gap-3">
                <View className="flex-1 bg-surface rounded-xl p-3 border border-border/70">
                  <Text className="text-text-muted text-xs">📎 AI Scanned</Text>
                  <Text className="text-accent text-xl font-bold mt-1">
                    {scannedCount}
                  </Text>
                </View>
                <View className="flex-1 bg-surface rounded-xl p-3 border border-border/70">
                  <Text className="text-text-muted text-xs">Manual</Text>
                  <Text className="text-text text-xl font-bold mt-1">
                    {manualCount}
                  </Text>
                </View>
              </View>
            </View>

            {/* Top Merchants (from normalized merchant memory) */}
            <View className="bg-bg rounded-2xl p-4 border border-border">
              <Text className="text-text text-base font-medium mb-3">
                Top Merchants
              </Text>
              {topExpenseMerchants.length === 0 ? (
                <Text className="text-text-muted text-xs py-2">
                  Scan slips or enter merchants to see top spend locations
                </Text>
              ) : (
                <View className="gap-3">
                  {topExpenseMerchants.map((m) => (
                    <View
                      key={m.merchantNormalized}
                      className="flex-row items-center justify-between"
                    >
                      <View className="flex-row items-center gap-2.5 flex-1">
                        <View className="w-8 h-8 rounded-lg bg-surface items-center justify-center border border-border">
                          <MaterialCommunityIcons
                            name="storefront-outline"
                            size={16}
                            color={COLORS.accent}
                          />
                        </View>
                        <View className="flex-1">
                          <Text
                            className="text-text text-sm font-medium capitalize"
                            numberOfLines={1}
                          >
                            {m.merchantNormalized}
                          </Text>
                          <Text className="text-text-muted text-[11px]">
                            {m.txCount} {m.txCount === 1 ? "visit" : "visits"}
                          </Text>
                        </View>
                      </View>
                      <Text className="text-expense text-sm font-semibold">
                        {formatAmount(m.totalMinor)}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
