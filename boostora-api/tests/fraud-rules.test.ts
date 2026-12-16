import { describe, it, expect } from "vitest";
import { evaluateSubmission, flagForRejection, needsAcknowledgement, restrictionTransition, riskLevelOf, riskScoreOf, validateReviewInput, SubmissionFacts, Thresholds } from "../src/lib/fraud-rules";

const th: Thresholds = { fastSeconds: 20, velocityPerHour: 15, rejections7d: 5, sharedIpUsers: 3 };
const base: SubmissionFacts = {
  submissionId: "s1", userId: "u1", taskId: "t1", platform: "INSTAGRAM", elapsedSeconds: 60,
  sameFileOtherUsers: [], sameFileOtherTasksSameUser: [], sameLinkOtherUsers: [], sameUsernameOtherUsers: [], previouslyRejectedSameProof: [],
  usernameCheck: null, submissionsLastHour: 1, rejections7d: 0, reviewed7d: 0, sharedIp: null,
};
const now = new Date("2026-12-12T12:00:00Z");
const types = (f: Partial<SubmissionFacts>, t = th) => evaluateSubmission({ ...base, ...f }, t, now).map(c => c.type);

describe("evaluateSubmission", () => {
  it("raises nothing for an ordinary submission", () => expect(types({})).toEqual([]));
  it("flags a screenshot used by another earner as HIGH", () => {
    const [c] = evaluateSubmission({ ...base, sameFileOtherUsers: ["x1", "x2"] }, th, now);
    expect(c.type).toBe("SCREENSHOT_REUSED_BY_OTHER_USER"); expect(c.severity).toBe("HIGH"); expect(c.dedupeKey).toBe("SCREENSHOT_REUSED_BY_OTHER_USER:s1");
  });
  it("flags reuse across tasks, shared link, shared username and resent rejected proof", () => {
    expect(types({ sameFileOtherTasksSameUser: ["a"] })).toEqual(["SCREENSHOT_REUSED_ACROSS_TASKS"]);
    expect(types({ sameLinkOtherUsers: ["a"] })).toEqual(["LINK_SHARED"]);
    expect(types({ sameUsernameOtherUsers: ["a"] })).toEqual(["USERNAME_SHARED"]);
    expect(types({ previouslyRejectedSameProof: ["a"] })).toEqual(["REJECTED_PROOF_RESENT"]);
  });
  it("flags an unregistered username only when the earner has registered accounts", () => {
    expect(types({ usernameCheck: { hasRegisteredAccounts: true, matches: false } })).toEqual(["USERNAME_NOT_REGISTERED"]);
    expect(types({ usernameCheck: { hasRegisteredAccounts: true, matches: true } })).toEqual([]);
    expect(types({ usernameCheck: { hasRegisteredAccounts: false, matches: false } })).toEqual([]);
  });
  it("flags fast submissions below the threshold only", () => {
    expect(types({ elapsedSeconds: 19 })).toEqual(["FAST_SUBMISSION"]);
    expect(types({ elapsedSeconds: 20 })).toEqual([]);
    expect(types({ elapsedSeconds: null })).toEqual([]);
  });
  it("flags velocity at the threshold, once per hour bucket", () => {
    expect(types({ submissionsLastHour: 14 })).toEqual([]);
    const a = evaluateSubmission({ ...base, submissionsLastHour: 15 }, th, now);
    const b = evaluateSubmission({ ...base, submissionsLastHour: 20 }, th, new Date(now.getTime() + 60_000));
    expect(a[0].type).toBe("HIGH_VELOCITY"); expect(a[0].dedupeKey).toBe(b[0].dedupeKey);
    const later = evaluateSubmission({ ...base, submissionsLastHour: 15 }, th, new Date(now.getTime() + 2 * 3_600_000));
    expect(later[0].dedupeKey).not.toBe(a[0].dedupeKey);
  });
  it("flags repeated rejections only when they are the majority", () => {
    expect(types({ rejections7d: 5, reviewed7d: 12 })).toEqual([]);
    expect(types({ rejections7d: 5, reviewed7d: 9 })).toEqual(["REPEATED_REJECTIONS"]);
    expect(types({ rejections7d: 4, reviewed7d: 4 })).toEqual([]);
  });
  it("flags shared IPs at the threshold", () => {
    expect(types({ sharedIp: { ip: "1.2.3.4", distinctUsers24h: 2 } })).toEqual([]);
    expect(types({ sharedIp: { ip: "1.2.3.4", distinctUsers24h: 3 } })).toEqual(["SHARED_IP"]);
  });
  it("can raise several flags together", () => expect(types({ sameFileOtherUsers: ["a"], elapsedSeconds: 5 }).sort()).toEqual(["FAST_SUBMISSION", "SCREENSHOT_REUSED_BY_OTHER_USER"]));
});

describe("risk score", () => {
  it("adds points for open and confirmed flags and ignores dismissed ones", () => {
    expect(riskScoreOf([{ severity: "HIGH", status: "OPEN" }, { severity: "LOW", status: "CONFIRMED" }, { severity: "MEDIUM", status: "DISMISSED" }])).toBe(7);
    expect(riskScoreOf([])).toBe(0);
  });
  it("maps scores to levels", () => {
    expect([0, 1, 2, 3, 5, 6, 12].map(riskLevelOf)).toEqual(["NONE", "LOW", "LOW", "MEDIUM", "MEDIUM", "HIGH", "HIGH"]);
  });
});

describe("validateReviewInput", () => {
  it("a rejection needs a reason and a code", () => {
    expect(validateReviewInput({ decision: "REJECT" })).not.toBeNull();
    expect(validateReviewInput({ decision: "REJECT", reason: "Blurry" })).not.toBeNull();
    expect(validateReviewInput({ decision: "REJECT", reason: "Blurry", reasonCode: "LOW_QUALITY" })).toBeNull();
    expect(validateReviewInput({ decision: "REJECT", reason: "x", reasonCode: "APPROVED_OK" })).not.toBeNull();
    expect(validateReviewInput({ decision: "REJECT", reason: "x", reasonCode: "NOPE" })).not.toBeNull();
  });
  it("an approval needs nothing, but cannot carry a rejection code or block resubmission", () => {
    expect(validateReviewInput({ decision: "APPROVE" })).toBeNull();
    expect(validateReviewInput({ decision: "APPROVE", reasonCode: "APPROVED_OK" })).toBeNull();
    expect(validateReviewInput({ decision: "APPROVE", reasonCode: "INVALID_PROOF" })).not.toBeNull();
    expect(validateReviewInput({ decision: "APPROVE", blockResubmission: true })).not.toBeNull();
  });
});

describe("approval acknowledgement", () => {
  it("is needed for open HIGH flags or a restricted earner", () => {
    expect(needsAcknowledgement({ openHighFlags: 0, userRestricted: false })).toBe(false);
    expect(needsAcknowledgement({ openHighFlags: 1, userRestricted: false })).toBe(true);
    expect(needsAcknowledgement({ openHighFlags: 0, userRestricted: true })).toBe(true);
  });
});

describe("restrictionTransition", () => {
  it("restricts only ACTIVE earners and lifts only RESTRICTED ones", () => {
    expect(restrictionTransition("EARNER", "ACTIVE", "RESTRICT")).toEqual({ ok: true, next: "RESTRICTED" });
    expect(restrictionTransition("EARNER", "RESTRICTED", "RESTRICT").ok).toBe(false);
    expect(restrictionTransition("EARNER", "BANNED", "RESTRICT").ok).toBe(false);
    expect(restrictionTransition("ADMIN", "ACTIVE", "RESTRICT").ok).toBe(false);
    expect(restrictionTransition("ADVERTISER", "ACTIVE", "RESTRICT").ok).toBe(false);
    expect(restrictionTransition("EARNER", "RESTRICTED", "LIFT")).toEqual({ ok: true, next: "ACTIVE" });
    expect(restrictionTransition("EARNER", "ACTIVE", "LIFT").ok).toBe(false);
    expect(restrictionTransition("EARNER", "SUSPENDED", "LIFT").ok).toBe(false);
  });
});

describe("flagForRejection", () => {
  it("only FRAUD_SUSPECTED raises a flag", () => {
    expect(flagForRejection("FRAUD_SUSPECTED")?.severity).toBe("HIGH");
    expect(flagForRejection("INVALID_PROOF")).toBeNull();
    expect(flagForRejection(undefined)).toBeNull();
  });
});
