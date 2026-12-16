import { describe, expect, it } from "vitest";
import { PROOF_INCOMING_TRANSFORMATION, PROOF_KEY_RE, canClaimProofDeletion, cloudinaryPublicId, decideProofPurge, formatForKey, isUploadUsable, signCloudinaryParams, storageConfigProblems } from "../src/lib/storage-rules";

const KEY = "3fa9c1d2e4b5a69788a1b2c3d4e5f607.png";
const HOUR = 3_600_000;

describe("storage rules (Stage 42)", () => {
  it("signs requests the way Cloudinary documents it", () => {
    // Worked example from Cloudinary's own documentation (secret "abcd").
    expect(signCloudinaryParams({ eager: "w_400,h_300,c_pad|w_260,h_200,c_crop", public_id: "sample_image", timestamp: 1315060510 }, "abcd")).toBe("bfd09f95f331f558cbd1320e67aa8d488770583e");
  });
  it("ignores the file, cloud name, resource type, api key and empty values, and does not depend on key order", () => {
    const a = signCloudinaryParams({ timestamp: 1, public_id: "x", type: "authenticated" }, "s");
    const b = signCloudinaryParams({ type: "authenticated", file: "bytes", api_key: "k", cloud_name: "c", resource_type: "image", public_id: "x", empty: "", nothing: undefined, timestamp: 1 }, "s");
    expect(b).toBe(a);
    expect(signCloudinaryParams({ timestamp: 1, public_id: "x", type: "authenticated" }, "other")).not.toBe(a);
  });
  it("builds a public id from the folder and the key, and refuses a bad key", () => {
    expect(cloudinaryPublicId("boostora/proofs", KEY)).toBe("boostora/proofs/3fa9c1d2e4b5a69788a1b2c3d4e5f607");
    expect(cloudinaryPublicId("/boostora//proofs/", KEY)).toBe("boostora/proofs/3fa9c1d2e4b5a69788a1b2c3d4e5f607");
    expect(cloudinaryPublicId("", KEY)).toBe("3fa9c1d2e4b5a69788a1b2c3d4e5f607");
    expect(() => cloudinaryPublicId("boostora", "../../etc/passwd")).toThrow();
    expect(formatForKey("3fa9c1d2e4b5a69788a1b2c3d4e5f607.jpg")).toBe("jpg");
    expect(PROOF_KEY_RE.test(KEY)).toBe(true);
  });
  it("limits the stored size on arrival", () => {
    expect(PROOF_INCOMING_TRANSFORMATION).toContain("c_limit");
    expect(PROOF_INCOMING_TRANSFORMATION).toContain("w_1600");
  });
  it("keeps a screenshot while a reviewer still needs it, deletes it once every submission using it is finished", () => {
    const base = { ageMs: 5 * HOUR, orphanGraceMs: 24 * HOUR };
    expect(decideProofPurge({ ...base, pendingRefs: 1, totalRefs: 1 })).toBe("KEEP_PENDING");
    expect(decideProofPurge({ ...base, pendingRefs: 1, totalRefs: 3 })).toBe("KEEP_PENDING"); // same file on another still-pending submission
    expect(decideProofPurge({ ...base, pendingRefs: 0, totalRefs: 1 })).toBe("PURGE_REVIEWED");
    expect(decideProofPurge({ ...base, ageMs: 1000, pendingRefs: 0, totalRefs: 2 })).toBe("PURGE_REVIEWED"); // age does not matter once reviewed
  });
  it("deletes an upload nobody used only after the grace period", () => {
    expect(decideProofPurge({ pendingRefs: 0, totalRefs: 0, ageMs: 23 * HOUR, orphanGraceMs: 24 * HOUR })).toBe("KEEP_NEW_ORPHAN");
    expect(decideProofPurge({ pendingRefs: 0, totalRefs: 0, ageMs: 24 * HOUR, orphanGraceMs: 24 * HOUR })).toBe("PURGE_ORPHAN");
  });
  it("offers an upload for a new submission only while it exists and is inside the grace period", () => {
    const now = Date.UTC(2026, 11, 13, 12);
    expect(isUploadUsable({ deletedAt: null, createdAt: new Date(now - HOUR) }, now, 24 * HOUR)).toBe(true);
    expect(isUploadUsable({ deletedAt: null, createdAt: new Date(now - 25 * HOUR) }, now, 24 * HOUR)).toBe(false);
    expect(isUploadUsable({ deletedAt: new Date(now), createdAt: new Date(now - HOUR) }, now, 24 * HOUR)).toBe(false);
    expect(isUploadUsable({ deletedAt: null, deletingAt: new Date(now), createdAt: new Date(now - HOUR) }, now, 24 * HOUR)).toBe(false);
  });
  it("requires the Cloudinary settings only when Cloudinary is chosen", () => {
    const e = { STORAGE_PROVIDER: "local", CLOUDINARY_CLOUD_NAME: "", CLOUDINARY_API_KEY: "", CLOUDINARY_API_SECRET: "", CLOUDINARY_FOLDER: "boostora/proofs" };
    expect(storageConfigProblems(e)).toEqual([]);
    expect(storageConfigProblems({ ...e, STORAGE_PROVIDER: "cloudinary" }).length).toBe(3);
    expect(storageConfigProblems({ ...e, STORAGE_PROVIDER: "cloudinary", CLOUDINARY_CLOUD_NAME: "my-cloud", CLOUDINARY_API_KEY: "1", CLOUDINARY_API_SECRET: "s" })).toEqual([]);
    expect(storageConfigProblems({ ...e, STORAGE_PROVIDER: "cloudinary", CLOUDINARY_CLOUD_NAME: "https://res.cloudinary.com/x", CLOUDINARY_API_KEY: "1", CLOUDINARY_API_SECRET: "s" }).length).toBe(1);
  });
});

describe("proof deletion lease eligibility", () => {
  const base = {
    deletedAt: null, deletingAt: null, supportTicketId: null, pendingRefs: 0, totalRefs: 1,
    ageMs: 30 * HOUR, orphanGraceMs: 24 * HOUR, leaseAgeMs: 0, leaseMs: 5 * 60_000,
  };
  it("claims a reviewed proof only after all pending references are gone", () => {
    expect(canClaimProofDeletion({ ...base, mode: "reviewed" })).toBe(true);
    expect(canClaimProofDeletion({ ...base, pendingRefs: 1, mode: "reviewed" })).toBe(false);
  });
  it("does not reclaim an active lease, but can recover an expired lease", () => {
    const deletingAt = new Date();
    expect(canClaimProofDeletion({ ...base, deletingAt, leaseAgeMs: 60_000, mode: "reviewed" })).toBe(false);
    expect(canClaimProofDeletion({ ...base, deletingAt, leaseAgeMs: 6 * 60_000, mode: "reviewed" })).toBe(true);
  });
  it("never deletes support attachments or already deleted assets", () => {
    expect(canClaimProofDeletion({ ...base, supportTicketId: "ticket", mode: "reviewed" })).toBe(false);
    expect(canClaimProofDeletion({ ...base, deletedAt: new Date(), mode: "reviewed" })).toBe(false);
  });
  it("deletes only aged orphan uploads", () => {
    expect(canClaimProofDeletion({ ...base, totalRefs: 0, ageMs: HOUR, mode: "orphan" })).toBe(false);
    expect(canClaimProofDeletion({ ...base, totalRefs: 0, mode: "orphan" })).toBe(true);
  });
});
