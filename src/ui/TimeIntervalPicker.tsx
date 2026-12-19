import { MaterialCommunityIcons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Modal, Pressable, Text, TextInput, View } from "react-native";
import {
  computeIntervalRange,
  formatDisplayDate,
  isValidCalendarDate,
  todayLocalDate,
} from "../domain/dates";
import { useLedgerStore } from "../store/useLedgerStore";
import { COLORS } from "./theme";

function CalendarBadgeIcon({ text, active }: { text: string; active: boolean }) {
  return (
    <View
      className={`w-9 h-9 rounded-lg border-2 items-center justify-center mb-1.5 ${
        active ? "border-text" : "border-text/80"
      }`}
    >
      <View className="w-full h-1.5 border-b border-text/70 mb-0.5" />
      <Text className="text-text text-[11px] font-bold leading-none">{text}</Text>
    </View>
  );
}

export function TimeIntervalBar() {
  const interval = useLedgerStore((s) => s.interval);
  const paydayStartDay = useLedgerStore((s) => s.settings.paydayStartDay);
  const updateSettings = useLedgerStore((s) => s.updateSettings);
  const setIntervalPreset = useLedgerStore((s) => s.setIntervalPreset);
  const setCustomRange = useLedgerStore((s) => s.setCustomRange);
  const stepInterval = useLedgerStore((s) => s.stepInterval);

  const [modalOpen, setModalOpen] = useState(false);
  const [showPaydayTip, setShowPaydayTip] = useState(true);
  const [editingPayday, setEditingPayday] = useState(false);
  const [showRangeEditor, setShowRangeEditor] = useState(false);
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

  const todayStr = todayLocalDate();
  const weekPreview = computeIntervalRange("week", interval.anchorDate, paydayStartDay);
  const monthPreview = computeIntervalRange("month", interval.anchorDate, paydayStartDay);
  const yearPreview = computeIntervalRange("year", interval.anchorDate, paydayStartDay);

  const canStep = interval.preset !== "all" && interval.preset !== "range";

  const handleApplyRange = () => {
    if (!isValidCalendarDate(rangeStart) || !isValidCalendarDate(rangeEnd)) {
      setRangeError("Use valid YYYY-MM-DD dates.");
      return;
    }
    setRangeError(null);
    setCustomRange(rangeStart, rangeEnd);
    setShowRangeEditor(false);
    setModalOpen(false);
  };

  return (
    <>
      {/* Minimal clean stepper bar matching reference UI */}
      <View className="flex-row items-center justify-between px-4 py-1.5">
        <Pressable
          onPress={() => canStep && stepInterval(-1)}
          disabled={!canStep}
          className="p-2"
          accessibilityLabel="Previous period"
        >
          <MaterialCommunityIcons
            name="chevron-left"
            size={20}
            color={canStep ? COLORS.textMuted : COLORS.border}
          />
        </Pressable>

        <Pressable
          onPress={() => {
            setShowRangeEditor(interval.preset === "range");
            setEditingPayday(false);
            setModalOpen(true);
          }}
          className="flex-row items-center gap-1 px-3 py-1.5 rounded-xl"
        >
          <Text className="text-text text-sm font-medium">{bounds.label}</Text>
          <MaterialCommunityIcons name="menu-down" size={18} color={COLORS.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => canStep && stepInterval(1)}
          disabled={!canStep}
          className="p-2"
          accessibilityLabel="Next period"
        >
          <MaterialCommunityIcons
            name="chevron-right"
            size={20}
            color={canStep ? COLORS.textMuted : COLORS.border}
          />
        </Pressable>
      </View>

      <Modal
        visible={modalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setModalOpen(false)}
      >
        <Pressable
          className="flex-1 bg-black/75 items-center justify-center px-5"
          onPress={() => setModalOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            className="w-full max-w-[360px] bg-surface rounded-3xl border border-border p-5"
          >
            <Text className="text-text text-xl font-semibold mb-4">
              Time interval
            </Text>

            {/* Payday Tip Banner */}
            {showPaydayTip ? (
              <Pressable
                onPress={() => setEditingPayday((v) => !v)}
                className="flex-row items-center gap-3 bg-bg rounded-2xl px-3.5 py-3 mb-3 border border-border/60"
              >
                <MaterialCommunityIcons
                  name="information-outline"
                  size={20}
                  color={COLORS.text}
                />
                <Text className="text-text text-xs leading-4 flex-1">
                  Your month can start on payday (day {paydayStartDay}) instead of the 1st. Tap to set it up.
                </Text>
                <Pressable
                  onPress={() => setShowPaydayTip(false)}
                  hitSlop={8}
                >
                  <MaterialCommunityIcons name="close" size={18} color={COLORS.textMuted} />
                </Pressable>
              </Pressable>
            ) : null}

            {editingPayday ? (
              <View className="flex-row items-center justify-between bg-bg rounded-2xl px-4 py-3 mb-3 border border-accent/50">
                <Text className="text-text text-xs font-medium">Payday start day</Text>
                <View className="flex-row items-center gap-3">
                  <Pressable
                    onPress={() =>
                      void updateSettings({
                        paydayStartDay: Math.max(1, paydayStartDay - 1),
                      })
                    }
                    className="w-8 h-8 rounded-lg bg-surface-elevated items-center justify-center"
                  >
                    <Text className="text-text font-bold">−</Text>
                  </Pressable>
                  <Text className="text-accent font-bold text-sm w-6 text-center">
                    {paydayStartDay}
                  </Text>
                  <Pressable
                    onPress={() =>
                      void updateSettings({
                        paydayStartDay: Math.min(28, paydayStartDay + 1),
                      })
                    }
                    className="w-8 h-8 rounded-lg bg-surface-elevated items-center justify-center"
                  >
                    <Text className="text-text font-bold">+</Text>
                  </Pressable>
                </View>
              </View>
            ) : null}

            {/* Select date range full-width tile */}
            <Pressable
              onPress={() => setShowRangeEditor((v) => !v)}
              className={`rounded-t-2xl py-4 px-3 items-center mb-1 ${
                interval.preset === "range" || showRangeEditor
                  ? "bg-surface-active"
                  : "bg-bg"
              }`}
            >
              <CalendarBadgeIcon
                text="•••"
                active={interval.preset === "range" || showRangeEditor}
              />
              <Text className="text-text text-sm font-medium">Select date range</Text>
            </Pressable>

            {showRangeEditor ? (
              <View className="bg-bg p-3.5 mb-1 border border-border gap-2.5">
                <View className="flex-row gap-2">
                  <View className="flex-1">
                    <Text className="text-text-muted text-[11px] mb-1">From</Text>
                    <TextInput
                      value={rangeStart}
                      onChangeText={setRangeStart}
                      placeholder="2026-01-01"
                      placeholderTextColor={COLORS.textMuted}
                      className="bg-surface text-text rounded-xl px-3 py-2 border border-border text-xs"
                    />
                  </View>
                  <View className="flex-1">
                    <Text className="text-text-muted text-[11px] mb-1">To</Text>
                    <TextInput
                      value={rangeEnd}
                      onChangeText={setRangeEnd}
                      placeholder="2026-12-31"
                      placeholderTextColor={COLORS.textMuted}
                      className="bg-surface text-text rounded-xl px-3 py-2 border border-border text-xs"
                    />
                  </View>
                </View>
                {rangeError ? (
                  <Text className="text-expense text-xs">{rangeError}</Text>
                ) : null}
                <Pressable
                  onPress={handleApplyRange}
                  className="bg-accent py-2.5 rounded-full items-center"
                >
                  <Text className="text-bg font-semibold text-xs">Apply range</Text>
                </Pressable>
              </View>
            ) : null}

            {/* 2x3 Grid matching reference screenshot */}
            <View className="gap-1">
              <View className="flex-row gap-1">
                <Pressable
                  onPress={() => {
                    setIntervalPreset("all");
                    setModalOpen(false);
                  }}
                  className={`flex-1 py-4 px-2 items-center ${
                    interval.preset === "all" ? "bg-surface-active" : "bg-bg"
                  }`}
                >
                  <CalendarBadgeIcon text="∞" active={interval.preset === "all"} />
                  <Text className="text-text text-sm font-medium">All time</Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    setIntervalPreset("day");
                    setModalOpen(false);
                  }}
                  className={`flex-1 py-4 px-2 items-center ${
                    interval.preset === "day" ? "bg-surface-active" : "bg-bg"
                  }`}
                >
                  <CalendarBadgeIcon text="■" active={interval.preset === "day"} />
                  <Text className="text-text text-sm font-medium">Choose a day</Text>
                </Pressable>
              </View>

              <View className="flex-row gap-1">
                <Pressable
                  onPress={() => {
                    setIntervalPreset("week");
                    setModalOpen(false);
                  }}
                  className={`flex-1 py-4 px-2 items-center ${
                    interval.preset === "week" ? "bg-surface-active" : "bg-bg"
                  }`}
                >
                  <CalendarBadgeIcon text="7" active={interval.preset === "week"} />
                  <Text className="text-text text-sm font-medium">Week</Text>
                  <Text className="text-text-muted text-[11px] mt-0.5 text-center" numberOfLines={1}>
                    {weekPreview.label}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    setIntervalPreset("today");
                    setModalOpen(false);
                  }}
                  className={`flex-1 py-4 px-2 items-center ${
                    interval.preset === "today" ? "bg-surface-active" : "bg-bg"
                  }`}
                >
                  <CalendarBadgeIcon text="1" active={interval.preset === "today"} />
                  <Text className="text-text text-sm font-medium">Today</Text>
                  <Text className="text-text-muted text-[11px] mt-0.5" numberOfLines={1}>
                    {formatDisplayDate(todayStr)}
                  </Text>
                </Pressable>
              </View>

              <View className="flex-row gap-1">
                <Pressable
                  onPress={() => {
                    setIntervalPreset("year");
                    setModalOpen(false);
                  }}
                  className={`flex-1 py-4 px-2 items-center rounded-bl-2xl ${
                    interval.preset === "year" ? "bg-surface-active" : "bg-bg"
                  }`}
                >
                  <CalendarBadgeIcon text="365" active={interval.preset === "year"} />
                  <Text className="text-text text-sm font-medium">Year</Text>
                  <Text className="text-text-muted text-[11px] mt-0.5">
                    {yearPreview.label} year
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    setIntervalPreset("month");
                    setModalOpen(false);
                  }}
                  className={`flex-1 py-4 px-2 items-center rounded-br-2xl ${
                    interval.preset === "month" ? "bg-surface-active" : "bg-bg"
                  }`}
                >
                  <CalendarBadgeIcon text="30" active={interval.preset === "month"} />
                  <Text className="text-text text-sm font-medium">Month</Text>
                  <Text className="text-text-muted text-[11px] mt-0.5 text-center" numberOfLines={1}>
                    {monthPreview.label}
                  </Text>
                </Pressable>
              </View>
            </View>

            <View className="items-end mt-4">
              <Pressable onPress={() => setModalOpen(false)} className="px-3 py-1.5">
                <Text className="text-accent text-sm font-semibold">Cancel</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
