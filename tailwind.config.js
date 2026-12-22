/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        border: "hsl(240 3.7% 16%)",
        input: "hsl(240 3.7% 15%)",
        ring: "hsl(240 3.7% 16%)",
        background: "hsl(240 3.7% 5%)",
        foreground: "hsl(240 4.9% 89.5%)",
        card: {
          DEFAULT: "hsl(240 3.7% 5%)",
          foreground: "hsl(240 4.9% 89.5%)",
        },
        primary: {
          DEFAULT: "hsl(240 100% 3.9%)",
          foreground: "hsl(0 0% 98%)",
        },
        secondary: {
          DEFAULT: "hsl(240 3.7% 15%)",
          foreground: "hsl(240 4.9% 92%)",
        },
        muted: {
          DEFAULT: "hsl(240 3.7% 15%)",
          foreground: "hsl(240 4.9% 89.5%)",
        },
        accent: {
          DEFAULT: "hsl(240 3.7% 15%)",
          foreground: "hsl(240 4.9% 92%)",
        },
        destructive: {
          DEFAULT: "hsl(0 89.6% 52.7%)",
          foreground: "hsl(0 0% 100%)",
        },
      },
    },
  },
  plugins: [],
}