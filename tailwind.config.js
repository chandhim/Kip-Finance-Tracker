/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      colors: {
        bg: "#0F1217",
        surface: "#171C24",
        "surface-elevated": "#202733",
        "surface-active": "#2C384B",
        border: "#262E3A",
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
