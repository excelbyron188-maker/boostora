"use client";
import { SessionProvider } from "@/components/auth/session-provider";
import { ThemeProvider } from "@/components/theme-provider";
import { ToastProvider } from "@/components/ui/toast";
import { PwaRegister } from "@/components/pwa-register";
import { CookieNotice } from "@/components/cookie-notice";

export function Providers({ children }: { children: React.ReactNode }) {
  return <ThemeProvider><ToastProvider><SessionProvider><PwaRegister />{children}<CookieNotice /></SessionProvider></ToastProvider></ThemeProvider>;
}
