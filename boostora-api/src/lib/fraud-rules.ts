/**
 * Pure fraud-monitoring rules (no database), so they can be tested on their own.
 * These are simple, explainable checks that raise a flag for an admin to look at.
 * They do not prove fraud and nothing here punishes anyone automatically.
 */

export const FLAG_TYPES = [
  "SCREENSHOT_REUSED_BY_OTHER_USER", // the same image file was sent by a different earner
  "SCREENSHOT_REUSED_ACROSS_TASKS",  // the same earner sent the same image for different tasks
  "REJECTED_PROOF_RESENT",           // the same proof was already rejected for this task and was sent again
  "USERNAME_SHARED",                 // the same username was claimed by different earners on the same platform
  "LINK_SHARED",                     // the same proof link was sent by a different earner
  "USERNAME_NOT_REGISTERED",         // the username is not one of the earner's own social accounts on that platform
  "FAST_SUBMISSION",                 // proof sent very soon after Start
  "HIGH_VELOCITY",                   // many submissions in one hour
  "REPEATED_REJECTIONS",             // many rejections in a week
  "SHARED_IP",                       // several earners submitting from one IP address
  "ADMIN_FRAUD_SUSPECTED",           // a reviewer rejected with the FRAUD_SUSPECTED code
] as const;
export type FlagType = typeof FLAG_TYPES[number];
export type Severity = "LOW" | "MEDIUM" | "HIGH";

export const REVIEW_CODES = ["APPROVED_OK", "INVALID_PROOF", "DUPLICATE_PROOF", "WRONG_ACCOUNT", "TASK_NOT_COMPLETED", "LOW_QUALITY", "FRAUD_SUSPECTED", "OTHER"] as const;
export type ReviewCode = typeof REVIEW_CODES[number];
/** Rejection codes that count as "invalid evidence" in monitoring. */
export const INVALID_EVIDENCE_CODES: readonly ReviewCode[] = ["INVALID_PROOF", "DUPLICATE_PROOF", "WRONG_ACCOUNT", "FRAUD_SUSPECTED"];

export const SEVERITY_POINTS: Record<Severity, number> = { LOW: 1, MEDIUM: 3, HIGH: 6 };

export type FlagCandidate = { type: FlagType; severity: Severity; summary: string; dedupeKey: string; evidence: Record<string, unknown> };

export type SubmissionFacts = {
  submissionId: string;
  userId: string;
  taskId: string;
  platform: string;
  elapsedSeconds: number | null;            // Start → submit
  sameFileOtherUsers: string[];             // submission ids by other earners with the same image (any task, not cancelled)
  sameFileOtherTasksSameUser: string[];     // submission ids by this earner with the same image on other tasks
  sameLinkOtherUsers: string[];             // submission ids by other earners with the same normalized link
  sameUsernameOtherUsers: string[];         // submission ids by other earners with the same username on the same platform
  previouslyRejectedSameProof: string[];    // this earner's REJECTED submissions for this task with the same image, link or username
  usernameCheck: { hasRegisteredAccounts: boolean; matches: boolean } | null; // null when the proof is not a username
  submissionsLastHour: number;              // this earner's, including this one
  rejections7d: number;
  reviewed7d: number;                       // approved + rejected in 7 days
  sharedIp: { ip: string; distinctUsers24h: number } | null;
};
export type Thresholds = { fastSeconds: number; velocityPerHour: number; rejections7d: number; sharedIpUsers: number };

const hourBucket = (d: Date) => Math.floor(d.getTime() / 3_600_000);
const dayBucket = (d: Date) => Math.floor(d.getTime() / 86_400_000);
const some = (a: string[]) => a.length > 0;

/** Turns the facts about one new submission into flags. Each flag has a dedupeKey, so running this twice for the same event cannot create the flag twice. */
export function evaluateSubmission(f: SubmissionFacts, th: Thresholds, now: Date = new Date()): FlagCandidate[] {
  const out: FlagCandidate[] = [];
  const add = (type: FlagType, severity: Severity, summary: string, key: string, evidence: Record<string, unknown>) =>
    out.push({ type, severity, summary, dedupeKey: `${type}:${key}`, evidence });

  if (some(f.sameFileOtherUsers)) add("SCREENSHOT_REUSED_BY_OTHER_USER", "HIGH", `This exact screenshot was also sent by ${new Set(f.sameFileOtherUsers).size === 1 ? "another earner" : "other earners"} (${f.sameFileOtherUsers.length} other submission${f.sameFileOtherUsers.length === 1 ? "" : "s"}).`, f.submissionId, { matchingSubmissionIds: f.sameFileOtherUsers.slice(0, 20) });
  if (some(f.sameFileOtherTasksSameUser)) add("SCREENSHOT_REUSED_ACROSS_TASKS", "MEDIUM", `The same screenshot was used for ${f.sameFileOtherTasksSameUser.length} other task submission${f.sameFileOtherTasksSameUser.length === 1 ? "" : "s"} by this earner.`, f.submissionId, { matchingSubmissionIds: f.sameFileOtherTasksSameUser.slice(0, 20) });
  if (some(f.previouslyRejectedSameProof)) add("REJECTED_PROOF_RESENT", "MEDIUM", "This earner sent proof that was already rejected for this task.", f.submissionId, { rejectedSubmissionIds: f.previouslyRejectedSameProof.slice(0, 20) });
  if (some(f.sameLinkOtherUsers)) add("LINK_SHARED", "MEDIUM", "The same proof link was sent by another earner.", f.submissionId, { matchingSubmissionIds: f.sameLinkOtherUsers.slice(0, 20) });
  if (some(f.sameUsernameOtherUsers)) add("USERNAME_SHARED", "MEDIUM", `The same ${f.platform} username was claimed by another earner.`, f.submissionId, { matchingSubmissionIds: f.sameUsernameOtherUsers.slice(0, 20) });
  if (f.usernameCheck && f.usernameCheck.hasRegisteredAccounts && !f.usernameCheck.matches) add("USERNAME_NOT_REGISTERED", "LOW", `The username is not one of this earner's registered ${f.platform} accounts.`, f.submissionId, {});
  if (f.elapsedSeconds !== null && f.elapsedSeconds < th.fastSeconds) add("FAST_SUBMISSION", "LOW", `Proof was sent ${Math.max(0, Math.round(f.elapsedSeconds))} seconds after Start (flag below ${th.fastSeconds} seconds).`, f.submissionId, { elapsedSeconds: Math.round(f.elapsedSeconds) });
  if (f.submissionsLastHour >= th.velocityPerHour) add("HIGH_VELOCITY", "MEDIUM", `${f.submissionsLastHour} submissions in the last hour (flag at ${th.velocityPerHour}).`, `${f.userId}:${hourBucket(now)}`, { submissionsLastHour: f.submissionsLastHour });
  if (f.rejections7d >= th.rejections7d && f.reviewed7d > 0 && f.rejections7d * 2 > f.reviewed7d) add("REPEATED_REJECTIONS", "MEDIUM", `${f.rejections7d} of ${f.reviewed7d} reviewed submissions were rejected in the last 7 days.`, `${f.userId}:${dayBucket(now)}`, { rejections7d: f.rejections7d, reviewed7d: f.reviewed7d });
  if (f.sharedIp && f.sharedIp.distinctUsers24h >= th.sharedIpUsers) add("SHARED_IP", "MEDIUM", `${f.sharedIp.distinctUsers24h} different earners submitted from the same IP address in 24 hours (flag at ${th.sharedIpUsers}).`, `${f.userId}:${f.sharedIp.ip}:${dayBucket(now)}`, { ip: f.sharedIp.ip, distinctUsers24h: f.sharedIp.distinctUsers24h });
  return out;
}

/** Risk points for a submission: flags that are still open or confirmed count, dismissed ones do not. */
export function riskScoreOf(flags: { severity: Severity; status: string }[]): number {
  return flags.reduce((sum, f) => sum + (f.status === "DISMISSED" ? 0 : SEVERITY_POINTS[f.severity]), 0);
}
export function riskLevelOf(score: number): "NONE" | "LOW" | "MEDIUM" | "HIGH" {
  if (score <= 0) return "NONE";
  if (score < 3) return "LOW";
  if (score < 6) return "MEDIUM";
  return "HIGH";
}

/** Reviewer input rules. Returns an error message, or null if the decision is acceptable. */
export function validateReviewInput(i: { decision: "APPROVE" | "REJECT"; reason?: string; reasonCode?: string; blockResubmission?: boolean }): string | null {
  if (i.reasonCode && !(REVIEW_CODES as readonly string[]).includes(i.reasonCode)) return "Unknown reason code.";
  if (i.decision === "REJECT") {
    if (!i.reason?.trim()) return "A rejection reason is required.";
    if (!i.reasonCode || i.reasonCode === "APPROVED_OK") return "Choose a rejection reason code.";
  } else {
    if (i.reasonCode && i.reasonCode !== "APPROVED_OK") return "An approval cannot use a rejection reason code.";
    if (i.blockResubmission) return "Only a rejection can block resubmission.";
  }
  return null;
}

/** Approving something risky needs the reviewer to say they looked at it. */
export function needsAcknowledgement(i: { openHighFlags: number; userRestricted: boolean }): boolean {
  return i.openHighFlags > 0 || i.userRestricted;
}

/** Only ACTIVE earners can be restricted; only RESTRICTED accounts can be lifted. Returns the new status or an error. */
export function restrictionTransition(accountType: string, status: string, action: "RESTRICT" | "LIFT"): { ok: true; next: "RESTRICTED" | "ACTIVE" } | { ok: false; error: string } {
  if (accountType !== "EARNER") return { ok: false, error: "Only earner accounts can be restricted here." };
  if (action === "RESTRICT") return status === "ACTIVE" ? { ok: true, next: "RESTRICTED" } : { ok: false, error: `This account is ${status}, so it cannot be restricted.` };
  return status === "RESTRICTED" ? { ok: true, next: "ACTIVE" } : { ok: false, error: "This account is not restricted." };
}

/** Whether a rejection reason code should raise a flag of its own. */
export function flagForRejection(code: string | undefined): { type: FlagType; severity: Severity; summary: string } | null {
  return code === "FRAUD_SUSPECTED" ? { type: "ADMIN_FRAUD_SUSPECTED", severity: "HIGH", summary: "A reviewer rejected this submission as suspected fraud." } : null;
}
