import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Circle, G, Line, Rect, Text as SvgText } from "react-native-svg";
import {
  computeIntervalRange,
  daysBetween,
  formatDisplayDate,
  todayLocalDate,
} from "../../domain/dates";
import { formatMoney } from "../../domain/money";
import type { CategoryKind, CategoryStatRow } from "../../domain/types";
import { useLedgerStore } from "../../store/useLedgerStore";
import { OverallBalanceHeader } from "../../ui/OverallBalanceHeader";
import { useTheme } from "../../ui/theme";
import { TimeIntervalBar } from "../../ui/TimeIntervalPicker";

function formatShortNumber(major: number): string {
  if (major >= 1_000_000) {
    return `${(major / 1_000_000).toFixed(1)}M`;
  }
  return Math.round(major).toLocaleString("en-US");
}

function StatsDonutChart({
  stats,
  selectedStat,
  currency,
  hideBalances,
}: {
  stats: readonly CategoryStatRow[];
  selectedStat: CategoryStatRow | null;
  currency: string;
  hideBalances: boolean;
}) {
  const { colors } = useTheme();
  const size = 236;
  const strokeWidth = 26;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativePct = 0;

  return (
    <View className="items-center justify-center py-3">
      <View
        className="relative items-center justify-center"
        style={{ width: size, height: size }}
      >
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <G rotation={-90} origin={`${size / 2}, ${size / 2}`}>
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={colors.surfaceElevated}
              strokeWidth={strokeWidth}
              fill="transparent"
            />
            {stats.map((row) => {
              const frac = Math.max(0, Math.min(1, row.percentage / 100));
              const gap = stats.length > 1 ? 4 : 0;
              const segLen = Math.max(0, frac * circumference - gap);
              const offset = circumference * (1 - cumulativePct);
              cumulativePct += frac;
              const isDimmed =
                selectedStat !== null && selectedStat.categoryId !== row.categoryId;

              return (
                <Circle
                  key={row.categoryId}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  stroke={row.categoryColor}
                  strokeOpacity={isDimmed ? 0.28 : 1}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${segLen} ${circumference - segLen}`}
                  strokeDashoffset={offset}
                  strokeLinecap="butt"
                  fill="transparent"
                />
              );
            })}
          </G>
        </Svg>

        {/* Center badge matching Screenshot 3 ("$" + "Not selected" or selected category) */}
        <View className="absolute items-center justify-center px-8">
          {selectedStat ? (
            <>
              <View
                className="w-12 h-12 rounded-2xl items-center justify-center mb-2"
                style={{ backgroundColor: `${selectedStat.categoryColor}22` }}
              >
                <MaterialCommunityIcons
                  name={selectedStat.categoryIcon as keyof typeof MaterialCommunityIcons.glyphMap}
                  size={24}
                  color={selectedStat.categoryColor}
                />
              </View>
              <Text
                className="text-text text-sm font-semibold text-center"
                numberOfLines={1}
              >
                {selectedStat.categoryName}
              </Text>
              <Text
                className="text-xs font-semibold mt-0.5"
                style={{ color: selectedStat.categoryColor }}
              >
                {formatMoney(selectedStat.totalMinor, currency, {
                  hideValue: hideBalances,
                  showDecimals: false,
                })}{" "}
                ({Math.round(selectedStat.percentage)}%)
              </Text>
            </>
          ) : (
            <>
              <View className="w-12 h-12 rounded-2xl bg-surface-elevated items-center justify-center mb-2">
                <Text className="text-text-muted text-xl font-semibold">$</Text>
              </View>
              <Text className="text-text-muted text-sm font-medium">
                Not selected
              </Text>
            </>
          )}
        </View>
      </View>
    </View>
  );
}

export default function StatisticsScreen() {
  const { colors } = useTheme();
  const periodIncomeMinor = useLedgerStore((s) => s.periodIncomeMinor);
  const periodExpenseMinor = useLedgerStore((s) => s.periodExpenseMinor);
  const expenseStats = useLedgerStore((s) => s.expenseStats);
  const incomeStats = useLedgerStore((s) => s.incomeStats);
  const cashFlowSeries = useLedgerStore((s) => s.cashFlowSeries);
  const topExpenseMerchants = useLedgerStore((s) => s.topExpenseMerchants);
  const transactions = useLedgerStore((s) => s.transactions);
  const interval = useLedgerStore((s) => s.interval);
  const settings = useLedgerStore((s) => s.settings);

  const [kind, setKind] = useState<CategoryKind>("expense");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

  const stats = kind === "expense" ? expenseStats : incomeStats;
  const activeTotalMinor = kind === "expense" ? periodExpenseMinor : periodIncomeMinor;
  const cashFlowMinor = periodIncomeMinor - periodExpenseMinor;
  const selectedStat = stats.find((s) => s.categoryId === selectedCategoryId) ?? null;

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

  // Compute span in days & start/end labels for "Average values (Based on N days)"
  const spanInfo = useMemo(() => {
    const today = todayLocalDate();
    if (bounds.start && bounds.end) {
      const days = Math.max(1, daysBetween(bounds.start, bounds.end) + 1);
      return {
        days,
        startLabel: formatDisplayDate(bounds.start),
        endLabel: formatDisplayDate(bounds.end),
      };
    }
    if (transactions.length === 0) {
      return {
        days: 1,
        startLabel: formatDisplayDate(today),
        endLabel: formatDisplayDate(today),
      };
    }
    let minDate = transactions[0].occurredAt;
    let maxDate = transactions[0].occurredAt;
    for (const tx of transactions) {
      if (tx.occurredAt < minDate) minDate = tx.occurredAt;
      if (tx.occurredAt > maxDate) maxDate = tx.occurredAt;
    }
    const days = Math.max(1, daysBetween(minDate, maxDate) + 1);
    return {
      days,
      startLabel: formatDisplayDate(minDate),
      endLabel: formatDisplayDate(maxDate),
    };
  }, [bounds, transactions]);

  const dailyAvgMinor = Math.round(activeTotalMinor / spanInfo.days);
  const weeklyAvgMinor = Math.round((activeTotalMinor / spanInfo.days) * 7);
  const monthlyAvgMinor = Math.round((activeTotalMinor / spanInfo.days) * 30.4375);
  const yearlyAvgMinor = Math.round((activeTotalMinor / spanInfo.days) * 365);

  const activeBars = useMemo(
    () =>
      cashFlowSeries.map((pt) => ({
        bucket: pt.bucket,
        valueMinor: kind === "expense" ? pt.expenseMinor : pt.incomeMinor,
      })),
    [cashFlowSeries, kind],
  );

  const maxBarMinor = Math.max(100, ...activeBars.map((b) => b.valueMinor));
  const barColor = kind === "expense" ? "#F43F5E" : colors.income;

  const formatWhole = (minor: number, signed = false) =>
    formatMoney(minor, settings.currency, {
      signed,
      hideValue: settings.hideBalances,
      showDecimals: false,
    });

  const formatDecimal = (minor: number) =>
    formatMoney(minor, settings.currency, {
      hideValue: settings.hideBalances,
      showDecimals: true,
    });

  const scannedCount = transactions.filter(
    (t) => t.source !== "manual" || Boolean(t.attachmentUri),
  ).length;

  return (
    <SafeAreaView className="flex-1 bg-bg" edges={["top"]}>
      <OverallBalanceHeader
        rightIcon="piggy-bank-outline"
        onRightPress={() => router.push("/budgets")}
        rightAccessibilityLabel="Open Budgets"
      />

      <TimeIntervalBar />

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 48 }}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Segmented Expenses / Incomes Switcher (Screenshot 7) */}
        <View className="flex-row bg-surface rounded-2xl p-1.5 border border-border/60 mb-3.5">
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
              {formatWhole(periodExpenseMinor)}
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
              {formatWhole(periodIncomeMinor)}
            </Text>
          </Pressable>
        </View>

        {/* 2. Cash Flow Bordered Card (Screenshot 7) */}
        <View
          className="rounded-2xl py-4 px-4 items-center mb-3.5 border bg-bg"
          style={{
            borderColor:
              cashFlowMinor < 0
                ? "rgba(248, 113, 113, 0.55)"
                : cashFlowMinor > 0
                  ? "rgba(52, 211, 153, 0.55)"
                  : colors.border,
          }}
        >
          <Text className="text-text text-sm font-medium mb-1">Cash flow</Text>
          <Text
            className="text-xl font-semibold"
            style={{
              color:
                cashFlowMinor < 0
                  ? colors.expense
                  : cashFlowMinor > 0
                    ? colors.income
                    : colors.textMuted,
            }}
          >
            {formatWhole(cashFlowMinor, true)}
          </Text>
        </View>

        {/* 3. Bar Chart Card with Dashed Y-Gridlines & Date Span (Screenshots 6 & 9) */}
        <View className="bg-bg rounded-2xl p-4 border border-border mb-3.5">
          {activeBars.length === 0 ? (
            <Text className="text-text-muted text-xs text-center py-10">
              No {kind} activity to chart in this period
            </Text>
          ) : (
            <>
              <Svg height={165} width="100%" viewBox="0 0 300 165">
                {[1, 0.66, 0.33, 0].map((ratio, idx) => {
                  const y = 16 + (1 - ratio) * 124;
                  const valMajor = (maxBarMinor / 100) * ratio;
                  return (
                    <G key={idx}>
                      <Line
                        x1={48}
                        y1={y}
                        x2={292}
                        y2={y}
                        stroke={colors.border}
                        strokeWidth={1}
                        strokeDasharray="3,3"
                      />
                      <SvgText
                        x={42}
                        y={y + 3}
                        fill={colors.textMuted}
                        fontSize={9}
                        textAnchor="end"
                      >
                        {settings.hideBalances ? "•••" : formatShortNumber(valMajor)}
                      </SvgText>
                    </G>
                  );
                })}

                {activeBars.map((pt, idx) => {
                  const plotW = 240;
                  const slotW = plotW / Math.max(1, activeBars.length);
                  const barW = Math.min(72, Math.max(10, slotW * 0.68));
                  const x = 50 + idx * slotW + (slotW - barW) / 2;
                  const barH = Math.max(
                    pt.valueMinor > 0 ? 4 : 0,
                    (pt.valueMinor / maxBarMinor) * 124,
                  );
                  return (
                    <G key={pt.bucket}>
                      <Rect
                        x={x}
                        y={140 - barH}
                        width={barW}
                        height={barH}
                        rx={4}
                        fill={barColor}
                      />
                      <SvgText
                        x={x + barW / 2}
                        y={156}
                        fill={colors.textMuted}
                        fontSize={9}
                        textAnchor="middle"
                      >
                        {pt.bucket.slice(-2)}
                      </SvgText>
                    </G>
                  );
                })}
              </Svg>

              <View className="flex-row items-center justify-between mt-1 px-1">
                <Text className="text-text-muted text-xs">{spanInfo.startLabel}</Text>
                <Text className="text-text-muted text-xs">{spanInfo.endLabel}</Text>
              </View>
            </>
          )}
        </View>

        {/* 4. Average Values Card (Screenshots 6 & 9) */}
        <View className="bg-bg rounded-2xl p-4 border border-border mb-3.5">
          <Text className="text-text text-base font-medium text-center">
            Average values
          </Text>
          <Text className="text-text-muted text-xs text-center mt-0.5 mb-4">
            Based on {spanInfo.days} {spanInfo.days === 1 ? "day" : "days"}
          </Text>

          <View className="gap-3">
            {(
              [
                ["Day", dailyAvgMinor],
                ["Week", weeklyAvgMinor],
                ["Month", monthlyAvgMinor],
                ["Year", yearlyAvgMinor],
              ] as const
            ).map(([label, val]) => (
              <View key={label} className="flex-row items-center justify-between">
                <Text className="text-text text-sm">{label}</Text>
                <Text className="text-text text-sm font-medium">
                  {formatDecimal(val)}
                </Text>
              </View>
            ))}
          </View>
        </View>

        {/* 5. Interactive Donut Chart Card (Screenshot 3) */}
        <View className="bg-bg rounded-2xl p-4 border border-border mb-3.5">
          <StatsDonutChart
            stats={stats}
            selectedStat={selectedStat}
            currency={settings.currency}
            hideBalances={settings.hideBalances}
          />
        </View>

        {/* 6. Unified Ranked Category Breakdown Card (exact Screenshot 4 layout!) */}
        <View className="bg-bg rounded-2xl p-4 border border-border mb-3.5">
          {stats.length === 0 ? (
            <Text className="text-text-muted text-sm text-center py-6">
              No {kind} entries in this period
            </Text>
          ) : (
            <View className="gap-4">
              {stats.map((row) => {
                const pct = Math.min(100, Math.max(0, row.percentage));
                const roundedPct = Math.round(pct);
                const totalTrack = 176;
                const fillW = Math.max(10, (pct / 100) * totalTrack);
                const gap = fillW < totalTrack - 8 ? 5 : 0;
                const remX = fillW + gap;
                const remW = Math.max(0, totalTrack - remX);
                const isSelected = selectedCategoryId === row.categoryId;

                return (
                  <View key={row.categoryId}>
                    <Pressable
                      onPress={() =>
                        setSelectedCategoryId(isSelected ? null : row.categoryId)
                      }
                      className={`flex-row items-center gap-3.5 rounded-xl p-1 ${
                        isSelected ? "bg-surface-active/35" : ""
                      }`}
                    >
                      <View
                        className="w-11 h-11 rounded-xl items-center justify-center"
                        style={{ backgroundColor: `${row.categoryColor}20` }}
                      >
                        <MaterialCommunityIcons
                          name={row.categoryIcon as keyof typeof MaterialCommunityIcons.glyphMap}
                          size={22}
                          color={row.categoryColor}
                        />
                      </View>

                      <View className="flex-1">
                        <View className="flex-row items-center justify-between mb-2">
                          <View className="flex-row items-center gap-1.5 flex-1 mr-2">
                            <Text
                              className="text-text text-sm font-medium"
                              numberOfLines={1}
                            >
                              {row.categoryName}
                            </Text>
                            {row.subcategories && row.subcategories.length > 0 ? (
                              <MaterialCommunityIcons
                                name={isSelected ? "chevron-up" : "chevron-down"}
                                size={15}
                                color={colors.textMuted}
                              />
                            ) : null}
                          </View>
                          <Text className="text-text text-sm font-semibold">
                            {formatWhole(row.totalMinor)}
                          </Text>
                        </View>

                        {/* Split 2-segment pill bar + % matching Screenshot 4 */}
                        <View className="flex-row items-center gap-2.5">
                          <View className="flex-1">
                            <Svg height={10} width="100%" viewBox="0 0 176 10">
                              <Rect
                                x={0}
                                y={1}
                                width={fillW}
                                height={8}
                                rx={4}
                                fill={row.categoryColor}
                              />
                              {remW > 4 ? (
                                <>
                                  <Rect
                                    x={remX}
                                    y={1}
                                    width={remW}
                                    height={8}
                                    rx={4}
                                    fill={colors.trackMuted}
                                  />
                                  <Circle
                                    cx={172}
                                    cy={5}
                                    r={2}
                                    fill={row.categoryColor}
                                  />
                                </>
                              ) : null}
                            </Svg>
                          </View>
                          <Text className="text-text text-xs font-medium w-9 text-right">
                            {roundedPct} %
                          </Text>
                        </View>
                      </View>
                    </Pressable>

                    {/* Expandable Subcategory Breakdown */}
                    {isSelected && row.subcategories && row.subcategories.length > 0 ? (
                      <View className="pl-14 pr-1 pt-2.5 pb-1 gap-2.5">
                        {row.subcategories.map((sub) => {
                          const subPct = Math.min(100, Math.max(0, sub.percentage));
                          const subFillW = Math.max(8, (subPct / 100) * totalTrack);
                          const subGap = subFillW < totalTrack - 8 ? 5 : 0;
                          const subRemX = subFillW + subGap;
                          const subRemW = Math.max(0, totalTrack - subRemX);
                          return (
                            <View key={sub.categoryId}>
                              <View className="flex-row items-center justify-between mb-1">
                                <Text
                                  className="text-text-muted text-xs font-medium flex-1 mr-2"
                                  numberOfLines={1}
                                >
                                  {sub.categoryName}
                                </Text>
                                <Text className="text-text text-xs font-semibold">
                                  {formatWhole(sub.totalMinor)}
                                </Text>
                              </View>
                              <View className="flex-row items-center gap-2.5">
                                <View className="flex-1">
                                  <Svg height={8} width="100%" viewBox="0 0 176 8">
                                    <Rect
                                      x={0}
                                      y={1}
                                      width={subFillW}
                                      height={6}
                                      rx={3}
                                      fill={sub.categoryColor}
                                    />
                                    {subRemW > 4 ? (
                                      <Rect
                                        x={subRemX}
                                        y={1}
                                        width={subRemW}
                                        height={6}
                                        rx={3}
                                        fill={colors.trackMuted}
                                      />
                                    ) : null}
                                  </Svg>
                                </View>
                                <Text className="text-text-muted text-[11px] font-medium w-9 text-right">
                                  {Math.round(subPct)} %
                                </Text>
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* 7. SlipLedger AI Insights: Top Merchants & Scanned Ratio */}
        {topExpenseMerchants.length > 0 || scannedCount > 0 ? (
          <View className="bg-bg rounded-2xl p-4 border border-border">
            <View className="flex-row items-center justify-between mb-3">
              <Text className="text-text text-sm font-semibold">
                Top Merchants &amp; AI Scans
              </Text>
              <Text className="text-accent text-xs font-medium">
                📎 {scannedCount}/{transactions.length} scanned
              </Text>
            </View>
            {topExpenseMerchants.length === 0 ? (
              <Text className="text-text-muted text-xs">
                Scan receipts or enter merchants to see top spend locations
              </Text>
            ) : (
              <View className="gap-2.5">
                {topExpenseMerchants.slice(0, 5).map((m) => (
                  <View
                    key={m.merchantNormalized}
                    className="flex-row items-center justify-between"
                  >
                    <Text
                      className="text-text text-sm capitalize flex-1 mr-2"
                      numberOfLines={1}
                    >
                      {m.merchantNormalized}
                    </Text>
                    <Text className="text-text-muted text-xs mr-3">
                      {m.txCount}×
                    </Text>
                    <Text className="text-expense text-sm font-semibold">
                      {formatWhole(m.totalMinor)}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
