export type Tone = "success" | "warning" | "error" | "info" | "neutral";

/** One place that decides how each backend status looks, so every screen shows the same status the same way. */
const TONES: Record<string, Tone> = {
  // accounts
  ACTIVE: "success", PENDING_VERIFICATION: "warning", RESTRICTED: "warning", SUSPENDED: "error", BANNED: "error", DEACTIVATED: "neutral",
  // submissions, social accounts, campaigns, refunds, withdrawals, tickets
  PENDING: "warning", PENDING_APPROVAL: "warning", APPROVED: "success", VERIFIED: "success", REJECTED: "error", FINAL_REJECTED: "error",
  CANCELLED: "neutral", EXPIRED: "neutral", DRAFT: "neutral", PAUSED: "info", COMPLETED: "success", STOPPED: "neutral", AVAILABLE: "success",
  ARCHIVED: "neutral", PROCESSING: "info", PAID: "success", FAILED: "error", OPEN: "warning", IN_PROGRESS: "info", AWAITING_USER: "info", RESOLVED: "success", CLOSED: "neutral",
};
export const toneFor = (status: string): Tone => TONES[status] ?? "neutral";
export const statusLabel = (status: string) => status.toLowerCase().replace(/_/g, " ").replace(/^\w/, c => c.toUpperCase());
