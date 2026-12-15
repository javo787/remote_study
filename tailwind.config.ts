import type { Config } from "tailwindcss";

/**
 * Every colour resolves to a CSS variable defined in src/app/globals.css, so the
 * same utilities work in the public (cream / #ff6a3d) and portal (#ff8a00) scopes
 * and in light / dark without `dark:` variants.
 */
const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        foreground: "var(--text)",
        surface: "var(--surface)",
        raised: "var(--surface-raised)",
        control: "var(--control-bg)",
        field: "var(--input-bg)",
        line: "var(--border)",
        ink: "var(--text)",
        "ink-2": "var(--text-secondary)",
        muted: "var(--text-muted)",
        brand: {
          DEFAULT: "var(--primary)",
          strong: "var(--primary-strong)",
          ink: "var(--accent-text)",
          dim: "var(--accent-dim)",
          soft: "var(--selected-bg)",
          navy: "var(--navy)",
        },
        ok: "var(--ok)",
        warn: "var(--warn)",
        bad: "var(--bad)",
        info: "var(--info)",
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
      },
      borderRadius: {
        shell: "var(--shell-radius)",
      },
      boxShadow: {
        soft: "0 1px 2px rgb(16 24 40 / 0.04), 0 8px 24px -12px rgb(16 24 40 / 0.12)",
        glow: "0 0 0 1px var(--accent-glow-soft), 0 8px 28px -10px var(--accent-glow)",
      },
      keyframes: {
        marquee: {
          from: { transform: "translateX(0)" },
          to: { transform: "translateX(-50%)" },
        },
        "rise-in": {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "sheet-up": {
          from: { opacity: "0", transform: "translateY(28px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "icon-drop": {
          "0%": { transform: "translateY(-16px) scale(1.14)" },
          "62%": { transform: "translateY(2px) scale(0.97)" },
          "100%": { transform: "translateY(0) scale(1)" },
        },
        shimmer: {
          from: { backgroundPosition: "200% 0" },
          to: { backgroundPosition: "-200% 0" },
        },
      },
      animation: {
        marquee: "marquee 40s linear infinite",
        "rise-in": "rise-in 0.45s ease-out both",
        "sheet-up": "sheet-up 0.38s cubic-bezier(0.2, 0.8, 0.2, 1) both",
        "icon-drop": "icon-drop 0.6s 0.3s cubic-bezier(0.3, 1.3, 0.5, 1) both",
        shimmer: "shimmer 1.6s linear infinite",
      },
    },
  },
  plugins: [],
};

export default config;
