import { getRegistrableDomain, isManagedPlatformHost } from "./site-domain";

/** Settings that are fine on a developer laptop but unsafe on a live server. Returns what is wrong; empty means OK. */
export function productionProblems(e: { NODE_ENV: string; FRONTEND_ORIGIN: string; API_URL: string; BANK_ENCRYPTION_KEY: string; DATABASE_URL: string; ADMIN_2FA_REQUIRED?: boolean; ALLOW_ADMIN_WITHOUT_2FA?: boolean; EMAIL_PROVIDER?: string; RESEND_API_KEY?: string; BREVO_API_KEY?: string; EMAIL_FROM?: string; TURNSTILE_SECRET_KEY?: string; RUN_JOBS_IN_API?: boolean; ALLOW_RENDER_TESTING?: boolean }): string[] {
  if (e.NODE_ENV !== "production") return [];
  const out: string[] = [];
  if (e.ADMIN_2FA_REQUIRED === false && !e.ALLOW_ADMIN_WITHOUT_2FA) out.push("ADMIN_2FA_REQUIRED must be true in production. Set ALLOW_ADMIN_WITHOUT_2FA=true only as an explicitly approved emergency override.");
  const renderTestMode = (() => {
    try {
      return e.ALLOW_RENDER_TESTING === true
        && new URL(e.FRONTEND_ORIGIN).hostname.endsWith(".onrender.com")
        && new URL(e.API_URL).hostname.endsWith(".onrender.com");
    } catch { return false; }
  })();
  if (e.RUN_JOBS_IN_API === true && !renderTestMode) out.push("RUN_JOBS_IN_API must be false for production. The API job runner is allowed only on an explicitly enabled Render-hosted test deployment.");
  if (!/^https:\/\//i.test(e.FRONTEND_ORIGIN)) out.push("FRONTEND_ORIGIN must be an https:// address in production.");
  if (!/^https:\/\//i.test(e.API_URL)) out.push("API_URL must be an https:// address in production.");
  try {
    const frontend = new URL(e.FRONTEND_ORIGIN);
    const api = new URL(e.API_URL);
    if (frontend.origin !== e.FRONTEND_ORIGIN || api.origin !== e.API_URL) out.push("FRONTEND_ORIGIN and API_URL must be origins only (no trailing slash, path, query or fragment).");
    const frontendDomain = getRegistrableDomain(frontend.hostname);
    const apiDomain = getRegistrableDomain(api.hostname);
    if (e.ALLOW_RENDER_TESTING && frontend.hostname.endsWith(".onrender.com") && api.hostname.endsWith(".onrender.com")) { /* Explicit Render testing mode; browser traffic is same-origin through the web proxy. */ }
    else if (isManagedPlatformHost(frontend.hostname) || isManagedPlatformHost(api.hostname)) {
      out.push("Production FRONTEND_ORIGIN and API_URL must use your own custom domain, not .onrender.com, .vercel.app, .netlify.app, .herokuapp.com or .pages.dev. Configure DNS and HTTPS for both subdomains first.");
    } else if (!frontendDomain || !apiDomain || frontendDomain !== apiDomain) {
      out.push("Production FRONTEND_ORIGIN and API_URL must share the same registrable domain (for example, https://app.example.com and https://api.example.com). Configure both custom domains under the same registered domain.");
    }
  } catch {
    out.push("FRONTEND_ORIGIN and API_URL must be valid absolute HTTPS URLs on the same registrable domain.");
  }
  if (/^0+$/.test(e.BANK_ENCRYPTION_KEY) || new Set(e.BANK_ENCRYPTION_KEY.toLowerCase()).size < 6) out.push("BANK_ENCRYPTION_KEY looks like a placeholder. Generate a random 32-byte hex key and back it up safely.");
  if (/:password@|:postgres@|:boostora_dev@/.test(e.DATABASE_URL)) out.push("DATABASE_URL uses a default or weak database password.");
  if (e.EMAIL_PROVIDER === "resend" && (!e.RESEND_API_KEY?.trim() || !e.EMAIL_FROM?.trim())) out.push("EMAIL_PROVIDER=resend requires RESEND_API_KEY and EMAIL_FROM before production can start.");
  if (e.EMAIL_PROVIDER === "brevo" && (!e.BREVO_API_KEY?.trim() || !e.EMAIL_FROM?.trim())) out.push("EMAIL_PROVIDER=brevo requires BREVO_API_KEY and EMAIL_FROM before production can start.");
  if (e.EMAIL_PROVIDER === "brevo-resend" && (!e.BREVO_API_KEY?.trim() || !e.RESEND_API_KEY?.trim() || !e.EMAIL_FROM?.trim())) out.push("EMAIL_PROVIDER=brevo-resend requires BREVO_API_KEY, RESEND_API_KEY and EMAIL_FROM before production can start.");
  if (!e.TURNSTILE_SECRET_KEY?.trim()) out.push("TURNSTILE_SECRET_KEY is required in production. Configure Cloudflare Turnstile before starting the API.");
  return out;
}

/** Not fatal, but the owner should know: settings that start fine yet leave a feature not working on a live server. */
export function productionWarnings(e: { NODE_ENV: string; EMAIL_PROVIDER: string; ADMIN_2FA_REQUIRED?: boolean; PAYMENT_PROVIDER?: string; KORAPAY_MODE?: string; KORAPAY_LIVE_ENABLED?: boolean; ALLOW_ADMIN_WITHOUT_2FA?: boolean; RUN_JOBS_IN_API?: boolean; ALLOW_RENDER_TESTING?: boolean }): string[] {
  if (e.NODE_ENV !== "production") return [];
  const out: string[] = [];
  if (!e.ADMIN_2FA_REQUIRED && e.ALLOW_ADMIN_WITHOUT_2FA) out.push("EMERGENCY OVERRIDE: administrator two-factor authentication is disabled. Disable ALLOW_ADMIN_WITHOUT_2FA immediately after recovery.");
  if (e.RUN_JOBS_IN_API && e.ALLOW_RENDER_TESTING) out.push("TEST-ONLY MODE: recurring jobs are running inside the API because Render Free does not provide background workers. Set RUN_JOBS_IN_API=false and deploy a dedicated worker before production.");
  if (e.PAYMENT_PROVIDER === "none") out.push("Korapay pay-ins are disabled; advertiser online deposits are unavailable.");
  if (e.PAYMENT_PROVIDER === "korapay" && e.KORAPAY_MODE === "live" && !e.KORAPAY_LIVE_ENABLED) out.push("Korapay live mode is configured but live money movement is explicitly disabled.");
  if (e.EMAIL_PROVIDER === "none") out.push("Email delivery is disabled; verification, password resets and notification emails will remain queued.");
  if (e.EMAIL_PROVIDER === "console") out.push("Console email delivery is for local development only; production email will not be delivered.");
  return out;
}
