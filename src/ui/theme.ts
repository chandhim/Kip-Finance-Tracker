import { vars } from "nativewind";
import { useColorScheme } from "react-native";
import type { ThemeMode } from "../domain/types";
import { useLedgerStore } from "../store/useLedgerStore";

export interface ThemeColors {
  bg: string;
  surface: string;
  surfaceElevated: string;
  surfaceActive: string;
  border: string;
  accent: string;
  income: string;
  expense: string;
  warning: string;
  text: string;
  textMuted: string;
  trackMuted: string;
  confirmBg: string;
  confirmText: string;
  archiveBtnBg: string;
  deleteBtnBg: string;
}

export const DARK_COLORS: ThemeColors = {
  bg: "#0F1217",
  surface: "#171C24",
  surfaceElevated: "#202733",
  surfaceActive: "#2C384B",
  border: "#262E3A",
  accent: "#A8C7FA",
  income: "#34D399",
  expense: "#F87171",
  warning: "#FBBF24",
  text: "#F1F5F9",
  textMuted: "#94A3B8",
  trackMuted: "#334155",
  confirmBg: "#1D5D8F",
  confirmText: "#F1F5F9",
  archiveBtnBg: "#475569",
  deleteBtnBg: "#991B1B",
};

export const LIGHT_COLORS: ThemeColors = {
  bg: "#F4F7FB",
  surface: "#FFFFFF",
  surfaceElevated: "#EBF0F7",
  surfaceActive: "#DBEAFE",
  border: "#D8E1EE",
  accent: "#2563EB",
  income: "#059669",
  expense: "#DC2626",
  warning: "#D97706",
  text: "#0F172A",
  textMuted: "#64748B",
  trackMuted: "#CBD5E1",
  confirmBg: "#2563EB",
  confirmText: "#FFFFFF",
  archiveBtnBg: "#64748B",
  deleteBtnBg: "#DC2626",
};

// Backwards-compatible default export for non-hook utilities
export const COLORS = DARK_COLORS;

export const DARK_THEME_VARS = vars({
  "--color-bg": "15 18 23",
  "--color-surface": "23 28 36",
  "--color-surface-elevated": "32 39 51",
  "--color-surface-active": "44 56 75",
  "--color-border": "38 46 58",
  "--color-accent": "168 199 250",
  "--color-income": "52 211 153",
  "--color-expense": "248 113 113",
  "--color-warning": "251 191 36",
  "--color-text": "241 245 249",
  "--color-text-muted": "148 163 184",
});

export const LIGHT_THEME_VARS = vars({
  "--color-bg": "244 247 251",
  "--color-surface": "255 255 255",
  "--color-surface-elevated": "235 240 247",
  "--color-surface-active": "219 234 254",
  "--color-border": "216 225 238",
  "--color-accent": "37 99 235",
  "--color-income": "5 150 105",
  "--color-expense": "220 38 38",
  "--color-warning": "217 119 6",
  "--color-text": "15 23 42",
  "--color-text-muted": "100 116 139",
});

export function useTheme() {
  const mode: ThemeMode = useLedgerStore((s) => s.settings.themeMode);
  const systemScheme = useColorScheme();
  const resolved: "dark" | "light" =
    mode === "system" ? (systemScheme === "light" ? "light" : "dark") : mode;
  const isDark = resolved === "dark";

  return {
    mode,
    resolved,
    isDark,
    colors: isDark ? DARK_COLORS : LIGHT_COLORS,
    themeVars: isDark ? DARK_THEME_VARS : LIGHT_THEME_VARS,
  };
}
