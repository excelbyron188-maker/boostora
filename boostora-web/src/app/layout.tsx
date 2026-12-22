import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "@/providers";
import { THEME_INIT_SCRIPT } from "@/lib/theme";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Boostora", template: "%s · Boostora" },
  description: "Earn from simple social tasks, or grow your reach with real engagement.",
  applicationName: "Boostora",
  icons: { icon: [{ url: "/icons/boostora-brand.svg", type: "image/svg+xml" }], apple: "/icons/boostora-brand.svg" },
  appleWebApp: { capable: true, title: "Boostora", statusBarStyle: "default" },
};
// viewport-fit=cover lets the layouts use the safe-area padding on phones with a notch.
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#064D2B" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} /></head>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
