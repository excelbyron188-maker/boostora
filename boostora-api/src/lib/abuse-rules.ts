import { createHash } from "crypto";

export function sanitiseContactName(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

export function emailLimitKey(purpose: string, email: string): string {
  const digest = createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
  return `email:${purpose}:${digest}`;
}

export function loginRequiresCaptcha(accountFailures: number, threshold = 50): boolean {
  return accountFailures >= threshold;
}
