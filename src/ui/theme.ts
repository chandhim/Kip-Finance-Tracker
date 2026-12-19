export const COLORS = {
  bg: "#12151A",
  surface: "#1C2128",
  surfaceElevated: "#252B34",
  border: "#2D343F",
  accent: "#A8C7FA",
  income: "#34D399",
  expense: "#F87171",
  warning: "#FBBF24",
  text: "#F1F5F9",
  textMuted: "#94A3B8",
} as const;

export type ThemeColorKey = keyof typeof COLORS;
