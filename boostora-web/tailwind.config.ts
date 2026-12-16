import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

// Every colour comes from a CSS variable in globals.css (HSL triplets) so shadcn/ui components and
// Boostora's own tokens share one palette. Change a colour there, not here.
const c = (v: string) => `hsl(var(--${v}) / <alpha-value>)`;

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    container: { center: true, padding: "1rem" },
    extend: {
      colors: {
        background: c("background"), foreground: c("foreground"),
        card: { DEFAULT: c("card"), foreground: c("card-foreground") },
        popover: { DEFAULT: c("card"), foreground: c("card-foreground") },
        primary: { DEFAULT: c("primary"), foreground: c("primary-foreground") },
        secondary: { DEFAULT: c("secondary"), foreground: c("secondary-foreground") },
        muted: { DEFAULT: c("subtle"), foreground: c("muted-foreground") },
        accent: { DEFAULT: c("pale"), foreground: c("brand-deep") },
        destructive: { DEFAULT: c("error"), foreground: c("white") },
        border: c("border"), input: c("border"), ring: c("brand-link"),
        brand: { link: c("brand-link"), ink: c("brand-ink"), deep: c("brand-deep"), forest: c("brand-forest"), green: c("brand-green"), lime: c("lime"), "lime-soft": c("lime-soft"), pale: c("pale") },
        ink: c("foreground"), subtle: c("subtle"),
        success: c("success"), warning: { DEFAULT: c("warning"), foreground: c("warning-foreground") }, error: c("error"), info: c("info"),
      },
      borderRadius: { lg: "var(--radius)", md: "calc(var(--radius) - 4px)", sm: "calc(var(--radius) - 8px)", card: "20px" },
      fontFamily: { sans: ["var(--font-inter)", "Inter", "ui-sans-serif", "system-ui", "sans-serif"] },
      fontSize: {
        meta: ["11px", { lineHeight: "15px" }],
        small: ["12.5px", { lineHeight: "18px" }],
        body: ["14px", { lineHeight: "20px" }],
        title: ["15px", { lineHeight: "20px" }],
        section: ["19px", { lineHeight: "26px" }],
        page: ["26px", { lineHeight: "32px" }],
        amount: ["32px", { lineHeight: "38px" }],
        greeting: ["30px", { lineHeight: "36px" }],
      },
      boxShadow: {
        card: "0 1px 2px rgba(6,61,37,.05), 0 4px 14px rgba(6,61,37,.06)",
        frame: "0 0 0 1px rgba(6,61,37,.06), 0 20px 50px rgba(6,61,37,.10)",
        lime: "0 6px 16px rgba(179,243,75,.45)",
      },
    },
  },
  plugins: [animate],
};
export default config;
