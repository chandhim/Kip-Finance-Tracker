import { MaterialCommunityIcons } from "@expo/vector-icons";
import React from "react";
import { Pressable, Text, View } from "react-native";
import { formatMoney } from "../domain/money";
import { useLedgerStore } from "../store/useLedgerStore";
import { useTheme } from "./theme";

interface OverallBalanceHeaderProps {
  rightIcon?: keyof typeof MaterialCommunityIcons.glyphMap;
  onRightPress?: () => void;
  rightAccessibilityLabel?: string;
  leftIcon?: keyof typeof MaterialCommunityIcons.glyphMap;
  onLeftPress?: () => void;
  leftAccessibilityLabel?: string;
}

/**
 * Consistent centered "Overall balance" header with inline privacy eye toggle
 * and crisp optional left/right action icons.
 */
export function OverallBalanceHeader({
  rightIcon,
  onRightPress,
  rightAccessibilityLabel,
  leftIcon,
  onLeftPress,
  leftAccessibilityLabel,
}: OverallBalanceHeaderProps) {
  const netBalanceMinor = useLedgerStore((s) => s.netBalanceMinor);
  const currency = useLedgerStore((s) => s.settings.currency);
  const hideBalances = useLedgerStore((s) => s.settings.hideBalances);
  const updateSettings = useLedgerStore((s) => s.updateSettings);
  const { colors } = useTheme();

  return (
    <View className="flex-row items-center justify-between px-4 pt-2 pb-3">
      <View className="w-10 items-start">
        {leftIcon && onLeftPress ? (
          <Pressable
            onPress={onLeftPress}
            className="w-10 h-10 rounded-full items-center justify-center"
            accessibilityLabel={leftAccessibilityLabel ?? "Action"}
          >
            <MaterialCommunityIcons name={leftIcon} size={22} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <Pressable
        onPress={() => void updateSettings({ hideBalances: !hideBalances })}
        className="items-center"
        accessibilityLabel="Toggle balance visibility"
      >
        <View className="flex-row items-center gap-1.5">
          <Text className="text-text-muted text-xs font-medium">Overall balance</Text>
          <MaterialCommunityIcons
            name={hideBalances ? "eye-off-outline" : "eye-outline"}
            size={14}
            color={colors.textMuted}
          />
        </View>
        <Text
          className="text-text text-2xl font-semibold mt-0.5 tracking-tight"
          numberOfLines={1}
        >
          {formatMoney(netBalanceMinor, currency, {
            hideValue: hideBalances,
            showDecimals: false,
          })}
        </Text>
      </Pressable>

      <View className="w-10 items-end">
        {rightIcon && onRightPress ? (
          <Pressable
            onPress={onRightPress}
            className="w-10 h-10 rounded-full items-center justify-center"
            accessibilityLabel={rightAccessibilityLabel ?? "Action"}
          >
            <MaterialCommunityIcons name={rightIcon} size={23} color={colors.text} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
