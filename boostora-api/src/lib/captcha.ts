import { env } from "../config/env";

let warnedMissingKey = false;
export function createCaptchaVerifier(secretKey: string, nodeEnv: string, fetcher: typeof fetch = fetch) {
  return async (token: string | undefined, ip?: string): Promise<boolean> => {
    if (!secretKey.trim()) return nodeEnv !== "production";
    if (!token?.trim()) return false;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5_000);
    try {
      const body = new URLSearchParams({ secret: secretKey, response: token.trim(), ...(ip ? { remoteip: ip } : {}) });
      const response = await fetcher("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body, signal: controller.signal });
      if (!response.ok) return false;
      const result = await response.json() as { success?: boolean };
      return result.success === true;
    } catch { return false; }
    finally { clearTimeout(timeout); }
  };
}

const verifyWithConfiguredKey = createCaptchaVerifier(env.TURNSTILE_SECRET_KEY, env.NODE_ENV);
export async function verifyCaptcha(token: string | undefined, ip?: string): Promise<boolean> {
  if (!env.TURNSTILE_SECRET_KEY.trim() && env.NODE_ENV !== "production" && !warnedMissingKey) {
    console.warn("Turnstile is not configured; CAPTCHA checks are skipped in development only."); warnedMissingKey = true;
  }
  return verifyWithConfiguredKey(token, ip);
}
