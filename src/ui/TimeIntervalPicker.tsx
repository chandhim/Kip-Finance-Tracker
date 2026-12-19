import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Modal, Pressable, Text, TextInput, View } from "react-native";
import { computeIntervalRange, isValidCalendarDate, todayLocalDate } from "../domain/dates";
import type { IntervalPreset } from "../domain/types";
import { useLedgerStore } from "../store/useLedgerStore";
import { COLORS } from "./theme";

const PRESETS: Array<{ key: IntervalPreset; label: string; icon: string }> = [
  { key: "today", label: "Today", icon: "calendar-today" },
  { key: "day", label: "Day", icon: "calendar-blank" },
  { key: "week", label: "Week", icon: "calendar-week" },
  { key: "month", label: "Month", icon: "calendar-month" },
  { key: "year", label: "Year", icon: "calendar" },
  { key: "all", label: "All time", icon: "infinity" },
  { key: "range", label: "Date range", icon: "calendar-range" },
];

export function TimeIntervalBar() {
  const interval = useLedgerStore((s) => s.interval);
  const paydayStartDay = useLedgerStore((s) => s.settings.paydayStartDay);
  const setIntervalPreset = useLedgerStore((s) => s.setIntervalPreset);
  const setCustomRange = useLedgerStore((s) => s.setCustomRange);
  const stepInterval = useLedgerStore((s) => s.stepInterval);

  const [modalOpen, setModalOpen] = useState(false);
  const [rangeStart, setRangeStart] = useState(interval.customStart ?? todayLocalDate());
  const [rangeEnd, setRangeEnd] = useState(interval.customEnd ?? todayLocalDate());
  const [rangeError, setRangeError] = useState<string | null>(null);

  const bounds = computeIntervalRange(
    interval.preset,
    interval.anchorDate,
    paydayStartDay,
    interval.customStart,
    interval.customEnd,
  );

  const canStep = interval.preset !== "all" && interval.preset !== "range";

  const handleApplyRange = () => {
    if (!isValidCalendarDate(rangeStart) || !isValidCalendarDate(rangeEnd)) {
      setRangeError("Use valid YYYY-MM-DD dates.");
      return;
    }
    setRangeError(null);
    setCustomRange(rangeStart, rangeEnd);
    setModalOpen(false);
  };

  return (
    <>
      <View className="flex-row items-center justify-between bg-surface rounded-xl border border-border px-2 py-1.5">
        <Pressable
          onPress={() => canStep && stepInterval(-1)}
          disabled={!canStep}
          className="p-2 rounded-lg"
          accessibilityLabel="Previous period"
        >
          <MaterialCommunityIcons
            name="chevron-left"
            size={20}
            color={canStep ? COLORS.text : COLORS.border}
          />
        </Pressable>

        <Pressable
          onPress={() => setModalOpen(true)}
          className="flex-row items-center gap-1.5 px-3 py-1 rounded-lg"
        >
          <MaterialCommunityIcons name="calendar-month" size={16} color={COLORS.accent} />
          <Text className="text-text text-sm font-medium">{bounds.label}</Text>
        </Pressable>

        <Pressable
          onPress={() => canStep && stepInterval(1)}
          disabled={!canStep}
          className="p-2 rounded-lg"
          accessibilityLabel="Next period"
        >
          <MaterialCommunityIcons
            name="chevron-right"
            size={20}
            color={canStep ? COLORS.text : COLORS.border}
          />
        </Pressable>
      </View>

      <Modal
        visible={modalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setModalOpen(false)}
      >
        <Pressable
          className="flex-1 bg-black/60 justify-end"
          onPress={() => setModalOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            className="bg-surface rounded-t-3xl border-t border-border p-5 pb-8"
          >
            <View className="w-10 h-1 rounded-full bg-border self-center mb-4" />
            <Text className="text-text text-base font-semibold mb-3">
              Select Time Interval
            </Text>

            <View className="flex-row flex-wrap gap-2 mb-4">
              {PRESETS.map((p) => {
                const active = interval.preset === p.key;
                return (
                  <Pressable
                    key={p.key}
                    onPress={() => {
                      if (p.key !== "range") {
                        setIntervalPreset(p.key);
                        setModalOpen(false);
                      } else {
                        setIntervalPreset("range");
                      }
                    }}
                    className={`flex-row items-center gap-1.5 px-3.5 py-2.5 rounded-xl border ${
                      active
                        ? "bg-accent/20 border-accent"
                        : "bg-surface-elevated border-border"
                    }`}
                  >
                    <MaterialCommunityIcons
                      name={p.icon as keyof typeof MaterialCommunityIcons.glyphMap}
                      size={16}
                      color={active ? COLORS.accent : COLORS.textMuted}
                    />
                    <Text
                      className={`text-sm font-medium ${
                        active ? "text-accent" : "text-text"
                      }`}
                    >
                      {p.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {interval.preset === "range" ? (
              <View className="bg-bg rounded-xl p-3.5 border border-border gap-3">
                <Text className="text-text-muted text-xs">
                  Custom date range (YYYY-MM-DD)
                </Text>
                <View className="flex-row gap-2">
                  <View className="flex-1">
                    <Text className="text-text-muted text-xs mb-1">From</Text>
                    <TextInput
                      value={rangeStart}
                      onChangeText={setRangeStart}
                      placeholder="2026-01-01"
                      placeholderTextColor={COLORS.textMuted}
                      className="bg-surface text-text rounded-lg px-3 py-2 border border-border text-sm"
                    />
                  </View>
                  <View className="flex-1">
                    <Text className="text-text-muted text-xs mb-1">To</Text>
                    <TextInput
                      value={rangeEnd}
                      onChangeText={setRangeEnd}
                      placeholder="2026-12-31"
                      placeholderTextColor={COLORS.textMuted}
                      className="bg-surface text-text rounded-lg px-3 py-2 border border-border text-sm"
                    />
                  </View>
                </View>
                {rangeError ? (
                  <Text className="text-expense text-xs">{rangeError}</Text>
                ) : null}
                <Pressable
                  onPress={handleApplyRange}
                  className="bg-accent py-2.5 rounded-xl items-center"
                >
                  <Text className="text-bg font-semibold text-sm">Apply Range</Text>
                </Pressable>
              </View>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
