import type { Config } from "tailwindcss"

const config: Config = {
  darkMode: ["class"],
  content: [
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      colors: {
        border: "hsl(240 3.7% 16%)",
        input: "hsl(240 3.7% 16%)",
        ring: "hsl(240 3.7% 16%)",
        background: "hsl(240 3.7% 5%)",
        foreground: "hsl(240 3.7% 16%)",
        primary: {
          DEFAULT: "hsl(240 100% 3.9%)",
          foreground: "hsl(0 0% 98%)",
        },
        secondary: {
          DEFAULT: "hsl(240 3.7% 15%)",
          foreground: "hsl(240 4.9% 92%)",
        },
        destructive: {
          DEFAULT: "hsl(0 89.6% 52.7%)",
          foreground: "hsl(0 0% 100%)",
        },
        muted: {
          DEFAULT: "hsl(240 3.7% 15%)",
          foreground: "hsl(240 4.9% 89.5%)",
        },
        accent: {
          DEFAULT: "hsl(240 3.7% 15%)",
          foreground: "hsl(240 4.9% 89.5%)",
        },
        card: {
          DEFAULT: "hsl(240 3.7% 5%)",
          foreground: "hsl(240 4.9% 89.5%)",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
    },
  },
  plugins: [],
}
export default config