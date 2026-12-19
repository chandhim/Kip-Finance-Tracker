/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        bg: "#12151A",
        surface: "#1C2128",
        "surface-elevated": "#252B34",
        border: "#2D343F",
        accent: "#A8C7FA",
        income: "#34D399",
        expense: "#F87171",
        warning: "#FBBF24",
        text: "#F1F5F9",
        "text-muted": "#94A3B8",
      },
    },
  },
  plugins: [],
};
