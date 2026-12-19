export const COLORS = {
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
} as const;

export type ThemeColorKey = keyof typeof COLORS;
