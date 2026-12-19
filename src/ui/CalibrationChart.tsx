import React from "react";
import { Text, View } from "react-native";
import Svg, { Rect } from "react-native-svg";
import type { FieldCalibrationBucket } from "../db/repository";
import type { FieldConfidenceMap } from "../domain/types";
import { useTheme } from "./theme";

interface CalibrationChartProps {
  calibration: Record<keyof FieldConfidenceMap, FieldCalibrationBucket>;
}

const FIELDS: Array<{ key: keyof FieldConfidenceMap; label: string }> = [
  { key: "amount", label: "Amount" },
  { key: "date", label: "Date" },
  { key: "merchant", label: "Merchant" },
  { key: "category", label: "Category" },
  { key: "currency", label: "Currency" },
];

const MIN_SAMPLE_SIZE = 20;

export function CalibrationChart({ calibration }: CalibrationChartProps) {
  const { colors } = useTheme();
  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-4 mb-1">
        <View className="flex-row items-center gap-1.5">
          <View className="w-3 h-3 rounded-sm bg-income" />
          <Text className="text-text-muted text-xs">High edit rate</Text>
        </View>
        <View className="flex-row items-center gap-1.5">
          <View className="w-3 h-3 rounded-sm bg-warning" />
          <Text className="text-text-muted text-xs">Check edit rate</Text>
        </View>
      </View>

      {FIELDS.map(({ key, label }) => {
        const bucket = calibration[key];
        const totalN = bucket.highTotal + bucket.checkTotal;
        const highPct =
          bucket.highEditRate !== null ? Math.round(bucket.highEditRate * 100) : 0;
        const checkPct =
          bucket.checkEditRate !== null ? Math.round(bucket.checkEditRate * 100) : 0;

        return (
          <View key={key} className="bg-bg rounded-xl p-3 border border-border">
            <View className="flex-row items-center justify-between mb-1.5">
              <Text className="text-text text-xs font-semibold">{label}</Text>
              {totalN < MIN_SAMPLE_SIZE ? (
                <Text className="text-text-muted text-[11px]">
                  Not enough data yet (n={totalN})
                </Text>
              ) : (
                <Text className="text-text-muted text-[11px]">
                  High {highPct}% (n={bucket.highTotal}) • Check {checkPct}% (n=
                  {bucket.checkTotal})
                </Text>
              )}
            </View>

            <Svg height={22} width="100%" viewBox="0 0 200 22">
              <Rect x={0} y={1} width={200} height={8} rx={4} fill={colors.surfaceElevated} />
              <Rect
                x={0}
                y={1}
                width={Math.max(bucket.highTotal > 0 ? 4 : 0, (highPct / 100) * 200)}
                height={8}
                rx={4}
                fill={colors.income}
              />
              <Rect x={0} y={13} width={200} height={8} rx={4} fill={colors.surfaceElevated} />
              <Rect
                x={0}
                y={13}
                width={Math.max(bucket.checkTotal > 0 ? 4 : 0, (checkPct / 100) * 200)}
                height={8}
                rx={4}
                fill={colors.warning}
              />
            </Svg>
          </View>
        );
      })}
    </View>
  );
}
