import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import React, { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import {
  buildMonthGrid,
  formatDisplayDate,
  formatMonthYear,
  isValidCalendarDate,
  todayLocalDate,
} from "../domain/dates";
import { useTheme } from "./theme";

const WEEKDAY_LABELS = ["M", "T", "W", "T", "F", "S", "S"] as const;

interface SingleCalendarProps {
  mode: "single";
  visible: boolean;
  title?: string;
  selectedDate: string;
  onSelectDate: (isoDate: string) => void;
  onClose: () => void;
}

interface RangeCalendarProps {
  mode: "range";
  visible: boolean;
  title?: string;
  startDate: string | null;
  endDate: string | null;
  onSelectRange: (start: string, end: string) => void;
  onClose: () => void;
}

export type CalendarPickerModalProps = SingleCalendarProps | RangeCalendarProps;

function parseYearMonth(iso: string | null | undefined): { year: number; month: number } {
  const safe = iso && isValidCalendarDate(iso) ? iso : todayLocalDate();
  const [y, m] = safe.split("-").map(Number);
  return { year: y, month: m - 1 };
}

export function CalendarPickerModal(props: CalendarPickerModalProps) {
  const { colors, themeVars } = useTheme();
  const today = todayLocalDate();
  const initialIso =
    props.mode === "single"
      ? props.selectedDate
      : (props.startDate ?? today);

  const [viewYM, setViewYM] = useState(() => parseYearMonth(initialIso));
  const [draftStart, setDraftStart] = useState<string | null>(
    props.mode === "range" ? props.startDate : null,
  );
  const [draftEnd, setDraftEnd] = useState<string | null>(
    props.mode === "range" ? props.endDate : null,
  );

  useEffect(() => {
    if (!props.visible) {
      return;
    }
    const anchor =
      props.mode === "single"
        ? props.selectedDate
        : (props.startDate ?? todayLocalDate());
    setViewYM(parseYearMonth(anchor));
    if (props.mode === "range") {
      setDraftStart(props.startDate);
      setDraftEnd(props.endDate);
    }
  }, [props.visible, props.mode, props.mode === "single" ? props.selectedDate : props.startDate, props.mode === "range" ? props.endDate : null]);

  const cells = useMemo(
    () => buildMonthGrid(viewYM.year, viewYM.month),
    [viewYM.year, viewYM.month],
  );

  const stepMonth = (delta: number) => {
    const d = new Date(Date.UTC(viewYM.year, viewYM.month + delta, 1));
    setViewYM({ year: d.getUTCFullYear(), month: d.getUTCMonth() });
  };

  const handleCellPress = (iso: string) => {
    void Haptics.selectionAsync();
    if (props.mode === "single") {
      props.onSelectDate(iso);
      props.onClose();
      return;
    }

    // Range selection: 1st tap sets start, 2nd tap sets end (swapping if reversed)
    if (!draftStart || (draftStart && draftEnd)) {
      setDraftStart(iso);
      setDraftEnd(null);
    } else if (iso < draftStart) {
      setDraftEnd(draftStart);
      setDraftStart(iso);
    } else {
      setDraftEnd(iso);
    }
  };

  const handleApplyRange = () => {
    if (props.mode !== "range" || !draftStart) {
      return;
    }
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    props.onSelectRange(draftStart, draftEnd ?? draftStart);
    props.onClose();
  };

  const handleJumpToday = () => {
    void Haptics.selectionAsync();
    const ym = parseYearMonth(today);
    setViewYM(ym);
    if (props.mode === "single") {
      props.onSelectDate(today);
      props.onClose();
    } else {
      setDraftStart(today);
      setDraftEnd(today);
    }
  };

  return (
    <Modal
      visible={props.visible}
      transparent
      animationType="fade"
      onRequestClose={props.onClose}
    >
      <Pressable
        style={themeVars}
        className="flex-1 bg-black/75 items-center justify-center px-4"
        onPress={props.onClose}
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          className="w-full max-w-[360px] bg-surface rounded-3xl border border-border p-5"
        >
          {/* Header */}
          <View className="flex-row items-center justify-between mb-3">
            <Text className="text-text text-lg font-semibold">
              {props.title ?? (props.mode === "range" ? "Select date range" : "Choose a day")}
            </Text>
            <Pressable
              onPress={handleJumpToday}
              className="px-3 py-1 rounded-full bg-surface-elevated border border-border"
            >
              <Text className="text-accent text-xs font-semibold">Today</Text>
            </Pressable>
          </View>

          {/* Range Preview Pill */}
          {props.mode === "range" ? (
            <View className="flex-row items-center justify-between bg-bg rounded-2xl px-3.5 py-2.5 border border-border mb-3">
              <View className="flex-1">
                <Text className="text-text-muted text-[10px] uppercase">From</Text>
                <Text className="text-text text-xs font-semibold mt-0.5">
                  {draftStart ? formatDisplayDate(draftStart) : "Tap start day"}
                </Text>
              </View>
              <MaterialCommunityIcons
                name="arrow-right"
                size={16}
                color={colors.textMuted}
              />
              <View className="flex-1 items-end">
                <Text className="text-text-muted text-[10px] uppercase">To</Text>
                <Text className="text-text text-xs font-semibold mt-0.5">
                  {draftEnd
                    ? formatDisplayDate(draftEnd)
                    : draftStart
                      ? "Tap end day"
                      : "—"}
                </Text>
              </View>
            </View>
          ) : null}

          {/* Month Stepper */}
          <View className="flex-row items-center justify-between mb-3 px-1">
            <Pressable
              onPress={() => stepMonth(-1)}
              className="w-9 h-9 rounded-xl bg-bg border border-border items-center justify-center"
              accessibilityLabel="Previous month"
            >
              <MaterialCommunityIcons name="chevron-left" size={20} color={colors.text} />
            </Pressable>
            <Text className="text-text text-base font-semibold">
              {formatMonthYear(viewYM.year, viewYM.month)}
            </Text>
            <Pressable
              onPress={() => stepMonth(1)}
              className="w-9 h-9 rounded-xl bg-bg border border-border items-center justify-center"
              accessibilityLabel="Next month"
            >
              <MaterialCommunityIcons name="chevron-right" size={20} color={colors.text} />
            </Pressable>
          </View>

          {/* Weekday Headers */}
          <View className="flex-row mb-1.5">
            {WEEKDAY_LABELS.map((lbl, idx) => (
              <View key={idx} className="flex-1 items-center py-1">
                <Text className="text-text-muted text-xs font-semibold">{lbl}</Text>
              </View>
            ))}
          </View>

          {/* 6x7 Calendar Grid */}
          <View className="flex-row flex-wrap">
            {cells.map((cell) => {
              const isToday = cell.iso === today;
              const isSelectedSingle =
                props.mode === "single" && cell.iso === props.selectedDate;
              const isRangeStart =
                props.mode === "range" && draftStart === cell.iso;
              const isRangeEnd =
                props.mode === "range" && draftEnd === cell.iso;
              const isInRange =
                props.mode === "range" &&
                draftStart !== null &&
                draftEnd !== null &&
                cell.iso > draftStart &&
                cell.iso < draftEnd;

              const isEndpoint = isSelectedSingle || isRangeStart || isRangeEnd;

              return (
                <Pressable
                  key={cell.iso}
                  onPress={() => handleCellPress(cell.iso)}
                  style={{ width: "14.2857%" }}
                  className="items-center justify-center py-1"
                >
                  <View
                    className={`w-9 h-9 rounded-full items-center justify-center ${
                      isEndpoint
                        ? "bg-accent"
                        : isInRange
                          ? "bg-surface-active"
                          : isToday
                            ? "border border-accent"
                            : ""
                    }`}
                  >
                    <Text
                      className={`text-sm font-medium ${
                        isEndpoint
                          ? "text-bg font-bold"
                          : cell.inMonth
                            ? "text-text"
                            : "text-text-muted/40"
                      }`}
                    >
                      {cell.day}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          {/* Footer Actions */}
          <View className="flex-row items-center justify-end gap-3 mt-4 pt-3 border-t border-border/60">
            <Pressable onPress={props.onClose} className="px-4 py-2">
              <Text className="text-text-muted text-sm font-semibold">Cancel</Text>
            </Pressable>
            {props.mode === "range" ? (
              <Pressable
                onPress={handleApplyRange}
                disabled={!draftStart}
                className={`px-5 py-2.5 rounded-full ${
                  draftStart ? "bg-accent" : "bg-surface-elevated"
                }`}
              >
                <Text
                  className={`text-sm font-bold ${
                    draftStart ? "text-bg" : "text-text-muted"
                  }`}
                >
                  Apply
                </Text>
              </Pressable>
            ) : null}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
