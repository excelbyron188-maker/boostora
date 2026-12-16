/** Pure task and proof rules (no database), so they can be tested on their own. */

export const PROOF_TYPES = ["SCREENSHOT", "USERNAME", "LINK", "SCREENSHOT_OR_USERNAME", "ANY"] as const;
export type ProofType = typeof PROOF_TYPES[number];
export type Proof = { proofText?: string; proofUrl?: string; proofFileKey?: string };

export function proofRequirementsText(proofType: string): string {
  switch (proofType) {
    case "SCREENSHOT": return "Upload a screenshot that shows you completed the task.";
    case "USERNAME": return "Enter the username you used to complete the task.";
    case "LINK": return "Paste a link that proves you completed the task.";
    case "ANY": return "Provide a screenshot, a username or a link as proof.";
    default: return "Upload a screenshot or enter the username you used.";
  }
}

const USERNAME_RE = /^[a-z0-9._-]{2,40}$/;
export const normalizeUsername = (input: string) => input.trim().replace(/^@+/, "").toLowerCase();

/** Returns an error message, or null if the proof satisfies the task's proof type. */
export function validateProof(proofType: string, p: Proof): string | null {
  const hasFile = !!p.proofFileKey, hasUrl = !!p.proofUrl, hasText = !!p.proofText?.trim();
  const needsUsername = proofType === "USERNAME" || proofType === "SCREENSHOT_OR_USERNAME";
  if (needsUsername && hasText && !USERNAME_RE.test(normalizeUsername(p.proofText!))) return "Enter just the username (letters, numbers, dots, dashes or underscores), without spaces.";
  switch (proofType) {
    case "SCREENSHOT": return hasFile ? null : "This task needs a screenshot.";
    case "USERNAME": return hasText ? null : "This task needs the username you used.";
    case "LINK": return hasUrl ? null : "This task needs a proof link.";
    case "ANY": return hasFile || hasUrl || hasText ? null : "Provide a screenshot, a username or a link.";
    default: return hasFile || hasText ? null : "This task needs a screenshot or the username you used.";
  }
}

/** Username to use for duplicate detection, or null if this proof is not a username. */
export function proofUsernameOf(proofType: string, p: Proof): string | null {
  if ((proofType === "USERNAME" || proofType === "SCREENSHOT_OR_USERNAME") && p.proofText?.trim()) return normalizeUsername(p.proofText);
  return null;
}

const TRACKING = /^(utm_.*|fbclid|igshid|igsh|gclid|si|feature|ref|ref_src|mibextid)$/i;
/** https only; lowercase host; no fragment, tracking parameters or trailing slash; sorted query. Returns null if unusable. */
export function normalizeProofUrl(input: string): string | null {
  let u: URL;
  try { u = new URL(input.trim()); } catch { return null; }
  if (u.protocol !== "https:") return null;
  u.hash = "";
  for (const k of [...u.searchParams.keys()]) if (TRACKING.test(k)) u.searchParams.delete(k);
  u.searchParams.sort();
  const path = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, "") : u.pathname;
  const q = u.searchParams.toString();
  return `https://${u.hostname.toLowerCase().replace(/^www\./, "")}${path}${q ? `?${q}` : ""}`;
}

/** Checks the Start → Submit gap. */
export function checkStartTiming(startedAt: Date, now: Date, minSeconds: number, windowMinutes: number): { ok: true } | { ok: false; error: string; retryAfterSec?: number } {
  const elapsed = (now.getTime() - startedAt.getTime()) / 1000;
  if (elapsed > windowMinutes * 60) return { ok: false, error: `Your start has expired (more than ${windowMinutes} minutes ago). Start the task again.` };
  if (elapsed < minSeconds) return { ok: false, error: "That was too quick. Complete the task first, then submit your proof.", retryAfterSec: Math.ceil(minSeconds - elapsed) };
  return { ok: true };
}

/** Attempts that count are PENDING, APPROVED and REJECTED; cancelled ones do not. */
export const attemptsLeft = (maxAttempts: number, used: number) => Math.max(0, maxAttempts - used);

/** Recognises an image by its first bytes instead of trusting the file name or Content-Type. */
export function detectImageType(b: Uint8Array): "png" | "jpeg" | "webp" | null {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return "png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "webp";
  return null;
}
export const MIME_FOR = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp" } as const;
export const EXT_FOR = { png: "png", jpeg: "jpg", webp: "webp" } as const;

export type MyStatus = "NOT_STARTED" | "STARTED" | "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
/** What the earner should see on a task card. */
export function myTaskStatus(latestSubmission: { status: string; createdAt: Date } | undefined, start: { status: string; startedAt: Date } | undefined): MyStatus {
  if (start && start.status === "STARTED" && (!latestSubmission || start.startedAt > latestSubmission.createdAt)) return "STARTED";
  if (latestSubmission) return latestSubmission.status as MyStatus;
  return "NOT_STARTED";
}
