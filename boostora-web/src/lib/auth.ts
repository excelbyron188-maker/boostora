import { api } from "./api";
import type { AccountType } from "./auth-paths";

export type AuthUser = {
  id: string; firstName: string; lastName: string; username: string; email: string;
  accountType: AccountType; status: string; emailVerifiedAt?: string | null; passwordSetupRequired?: boolean; referralCode?: string;
};

export const fetchMe = () => api<AuthUser>("/api/auth/me");

export async function login(input: { identifier: string; password: string; rememberMe: boolean; twoFactorCode?: string; captchaToken?: string }) {
  const data = await api<{ user: AuthUser }>("/api/auth/login", { method: "POST", auth: false, body: input });
  return data.user;
}

export async function logout() {
  await api<null>("/api/auth/logout", { method: "POST" });
}

export type RegisterInput = {
  firstName: string; lastName: string; username: string; email: string; password: string;
  accountType: "EARNER" | "ADVERTISER"; referralCode?: string; acceptedTerms: true; captchaToken?: string;
};
export const register = (body: RegisterInput) => api<{ id: string; email: string }>("/api/auth/register", { method: "POST", auth: false, body });

export const checkUsername = (username: string, signal?: AbortSignal) =>
  api<{ available: boolean; reason: "INVALID" | "TAKEN" | null }>("/api/auth/username-available", { query: { username }, auth: false, signal });

export const verifyEmail = (token: string) => api<{ status: string }>("/api/auth/verify-email", { method: "POST", auth: false, body: { token } });
export const resendVerification = (email: string, captchaToken?: string) => api<null>("/api/auth/resend-verification", { method: "POST", auth: false, body: { email, captchaToken } });
export const forgotPassword = (email: string, captchaToken?: string) => api<null>("/api/auth/forgot-password", { method: "POST", auth: false, body: { email, captchaToken } });
export const resetPassword = (token: string, password: string) => api<null>("/api/auth/reset-password", { method: "POST", auth: false, body: { token, password } });

/** Email delivery is off until a provider is connected (see boostora-api/src/services/mailer.ts). */
export const EMAIL_DELIVERY_ON = process.env.NEXT_PUBLIC_EMAIL_DELIVERY === "on";
export const GOOGLE_SIGNIN_ON = process.env.NEXT_PUBLIC_GOOGLE_SIGNIN === "on";
