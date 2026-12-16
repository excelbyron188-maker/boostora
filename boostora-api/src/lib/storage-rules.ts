import { createHash } from "crypto";

/** Pure storage rules (no database, no network), so they can be tested on their own. */

export type UploadPurpose = "PROOF" | "SUPPORT";

/** A file may only be attached to the workflow for which it was uploaded. Legacy null-purpose files must be uploaded again. */
export function uploadPurposeMatches(actual: UploadPurpose | null | undefined, expected: UploadPurpose): boolean {
  return actual === expected;
}

/** Shape of a stored proof file name: 32 random hex characters plus the real image type. */
export const PROOF_KEY_RE = /^[a-f0-9]{32}\.(png|jpg|webp)$/;

/**
 * Applied by Cloudinary when a screenshot arrives, before it is stored: nothing larger than 1600px on its longest side
 * (never enlarged) and automatic quality. Phone screenshots shrink a lot, and that is what the free storage counts.
 */
export const PROOF_INCOMING_TRANSFORMATION = "c_limit,w_1600,h_1600/q_auto:good";

const NOT_SIGNED = new Set(["file", "cloud_name", "resource_type", "api_key"]);
type ParamValue = string | number | boolean | string[] | null | undefined;

/**
 * Cloudinary's request signature: the parameters sorted by name and joined as name=value pairs with &, the API secret
 * added to the end, then SHA-1 (hex). The file itself, cloud name, resource type and API key are never part of it.
 */
export function signCloudinaryParams(params: Record<string, ParamValue>, apiSecret: string): string {
  const text = Object.keys(params).filter(k => !NOT_SIGNED.has(k)).sort()
    .flatMap(k => {
      const v = params[k];
      if (v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0)) return [];
      return [`${k}=${Array.isArray(v) ? v.join(",") : String(v)}`];
    }).join("&");
  return createHash("sha1").update(text + apiSecret).digest("hex");
}

/** File type (as Cloudinary names it) for a proof key, e.g. "3fa9…c1.png" -> "png". */
export function formatForKey(key: string): "png" | "jpg" | "webp" {
  if (!PROOF_KEY_RE.test(key)) throw new Error("Invalid file key.");
  return key.slice(key.lastIndexOf(".") + 1) as "png" | "jpg" | "webp";
}

/** Cloudinary public id for a proof key: the folder plus the key without its extension. */
export function cloudinaryPublicId(folder: string, key: string): string {
  formatForKey(key); // validates the key
  const clean = folder.split("/").map(s => s.trim()).filter(Boolean).join("/");
  const name = key.slice(0, key.lastIndexOf("."));
  return clean ? `${clean}/${name}` : name;
}

export type PurgeDecision = "KEEP_PENDING" | "KEEP_NEW_ORPHAN" | "PURGE_REVIEWED" | "PURGE_ORPHAN";

/**
 * What to do with one stored screenshot.
 *  - Still used by a submission waiting for review: keep it (the reviewer needs it).
 *  - Used only by submissions that are finished (approved, rejected or cancelled): delete it.
 *  - Used by nobody (uploaded but never submitted): delete it once it is older than the grace period.
 */
export function decideProofPurge(i: { pendingRefs: number; totalRefs: number; ageMs: number; orphanGraceMs: number }): PurgeDecision {
  if (i.pendingRefs > 0) return "KEEP_PENDING";
  if (i.totalRefs > 0) return "PURGE_REVIEWED";
  return i.ageMs >= i.orphanGraceMs ? "PURGE_ORPHAN" : "KEEP_NEW_ORPHAN";
}

/**
 * An uploaded file can be attached to a new submission (or reused by a repeat upload of the same image) only while it still exists
 * and is younger than the orphan grace period. Anything older may be deleted by the cleanup job at any moment, so it is not offered.
 */
export function isUploadUsable(f: { deletedAt: Date | null; deletingAt?: Date | null; createdAt: Date }, nowMs: number, orphanGraceMs: number): boolean {
  return f.deletedAt === null && (f.deletingAt ?? null) === null && nowMs - f.createdAt.getTime() < orphanGraceMs;
}

/** Settings that must be present for the chosen storage provider. Returns what is wrong; empty means OK. */
export function storageConfigProblems(e: { STORAGE_PROVIDER: string; CLOUDINARY_CLOUD_NAME: string; CLOUDINARY_API_KEY: string; CLOUDINARY_API_SECRET: string; CLOUDINARY_FOLDER: string }): string[] {
  if (e.STORAGE_PROVIDER !== "cloudinary") return [];
  const out: string[] = [];
  if (!e.CLOUDINARY_CLOUD_NAME.trim()) out.push("STORAGE_PROVIDER=cloudinary needs CLOUDINARY_CLOUD_NAME.");
  else if (!/^[A-Za-z0-9_-]+$/.test(e.CLOUDINARY_CLOUD_NAME.trim())) out.push("CLOUDINARY_CLOUD_NAME may only contain letters, numbers, dashes and underscores (copy the cloud name from the Cloudinary dashboard, not the URL).");
  if (!e.CLOUDINARY_API_KEY.trim()) out.push("STORAGE_PROVIDER=cloudinary needs CLOUDINARY_API_KEY.");
  if (!e.CLOUDINARY_API_SECRET.trim()) out.push("STORAGE_PROVIDER=cloudinary needs CLOUDINARY_API_SECRET.");
  if (!/^[A-Za-z0-9_\-/]+$/.test(e.CLOUDINARY_FOLDER.trim())) out.push("CLOUDINARY_FOLDER may only contain letters, numbers, dashes, underscores and slashes.");
  return out;
}

/** Pure eligibility rule for claiming the short deletion lease while holding the UploadedFile row lock. */
export function canClaimProofDeletion(i: {
  deletedAt: Date | null;
  deletingAt: Date | null;
  supportTicketId: string | null;
  pendingRefs: number;
  totalRefs: number;
  ageMs: number;
  orphanGraceMs: number;
  leaseAgeMs: number;
  leaseMs: number;
  mode: "reviewed" | "orphan";
}): boolean {
  if (i.deletedAt || i.supportTicketId || i.pendingRefs > 0) return false;
  if (i.deletingAt && i.leaseAgeMs < i.leaseMs) return false;
  if (i.mode === "reviewed") return i.totalRefs > 0;
  return i.totalRefs === 0 && i.ageMs >= i.orphanGraceMs;
}
