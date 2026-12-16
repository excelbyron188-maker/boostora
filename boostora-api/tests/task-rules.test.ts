import { describe, it, expect } from "vitest";
import { attemptsLeft, checkStartTiming, detectImageType, myTaskStatus, normalizeProofUrl, proofUsernameOf, validateProof } from "../src/lib/task-rules";

describe("validateProof", () => {
  it("SCREENSHOT needs a file", () => {
    expect(validateProof("SCREENSHOT", { proofFileKey: "a" })).toBeNull();
    expect(validateProof("SCREENSHOT", { proofText: "bob" })).not.toBeNull();
  });
  it("USERNAME needs a valid username", () => {
    expect(validateProof("USERNAME", { proofText: "@Bob_1" })).toBeNull();
    expect(validateProof("USERNAME", { proofText: "bob smith" })).not.toBeNull();
    expect(validateProof("USERNAME", { proofFileKey: "a" })).not.toBeNull();
  });
  it("LINK needs a link; default type accepts screenshot or username; ANY accepts anything", () => {
    expect(validateProof("LINK", { proofUrl: "https://x.com/a" })).toBeNull();
    expect(validateProof("LINK", { proofText: "x" })).not.toBeNull();
    expect(validateProof("SCREENSHOT_OR_USERNAME", { proofFileKey: "a" })).toBeNull();
    expect(validateProof("SCREENSHOT_OR_USERNAME", { proofText: "bob" })).toBeNull();
    expect(validateProof("SCREENSHOT_OR_USERNAME", { proofUrl: "https://x.com/a" })).not.toBeNull();
    expect(validateProof("ANY", { proofUrl: "https://x.com/a" })).toBeNull();
    expect(validateProof("ANY", {})).not.toBeNull();
  });
});

describe("proofUsernameOf", () => {
  it("normalizes usernames only for username-type proofs", () => {
    expect(proofUsernameOf("USERNAME", { proofText: " @BoB " })).toBe("bob");
    expect(proofUsernameOf("SCREENSHOT", { proofText: "my note" })).toBeNull();
    expect(proofUsernameOf("SCREENSHOT_OR_USERNAME", { proofFileKey: "a" })).toBeNull();
  });
});

describe("normalizeProofUrl", () => {
  it("makes trivially different links identical", () => {
    const a = normalizeProofUrl("https://www.Instagram.com/p/ABC/?utm_source=x&igsh=zzz#top");
    expect(a).toBe("https://instagram.com/p/ABC");
    expect(normalizeProofUrl("https://instagram.com/p/ABC")).toBe(a);
    expect(normalizeProofUrl("https://youtube.com/watch?v=1&si=abc")).toBe(normalizeProofUrl("https://www.youtube.com/watch?si=zzz&v=1"));
  });
  it("keeps meaningful query parameters and rejects non-https", () => {
    expect(normalizeProofUrl("https://youtube.com/watch?v=1")).not.toBe(normalizeProofUrl("https://youtube.com/watch?v=2"));
    expect(normalizeProofUrl("http://instagram.com/p/1")).toBeNull();
    expect(normalizeProofUrl("not a url")).toBeNull();
  });
});

describe("checkStartTiming", () => {
  const start = new Date("2026-12-12T10:00:00Z");
  const at = (s: number) => new Date(start.getTime() + s * 1000);
  it("rejects too quick and expired submissions, accepts in between", () => {
    expect(checkStartTiming(start, at(3), 10, 120)).toMatchObject({ ok: false, retryAfterSec: 7 });
    expect(checkStartTiming(start, at(10), 10, 120)).toEqual({ ok: true });
    expect(checkStartTiming(start, at(60 * 119), 10, 120)).toEqual({ ok: true });
    expect(checkStartTiming(start, at(60 * 121), 10, 120)).toMatchObject({ ok: false });
  });
});

describe("attempts", () => {
  it("never goes below zero", () => { expect(attemptsLeft(3, 1)).toBe(2); expect(attemptsLeft(3, 5)).toBe(0); });
});

describe("detectImageType", () => {
  it("recognises real image headers, not names", () => {
    expect(detectImageType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]))).toBe("png");
    expect(detectImageType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe("jpeg");
    expect(detectImageType(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]))).toBe("webp");
    expect(detectImageType(Uint8Array.from([0x3c, 0x73, 0x76, 0x67]))).toBeNull();   // SVG / text is refused
    expect(detectImageType(Uint8Array.from([0x4d, 0x5a, 0x90, 0x00]))).toBeNull();   // an .exe renamed to .png is refused
    expect(detectImageType(new Uint8Array(0))).toBeNull();
  });
});

describe("myTaskStatus", () => {
  const t0 = new Date("2026-12-12T10:00:00Z"), t1 = new Date("2026-12-12T11:00:00Z");
  it("shows where the earner is on a task", () => {
    expect(myTaskStatus(undefined, undefined)).toBe("NOT_STARTED");
    expect(myTaskStatus(undefined, { status: "STARTED", startedAt: t0 })).toBe("STARTED");
    expect(myTaskStatus({ status: "PENDING", createdAt: t1 }, { status: "SUBMITTED", startedAt: t0 })).toBe("PENDING");
    expect(myTaskStatus({ status: "REJECTED", createdAt: t0 }, { status: "STARTED", startedAt: t1 })).toBe("STARTED"); // started again after a rejection
    expect(myTaskStatus({ status: "REJECTED", createdAt: t1 }, { status: "SUBMITTED", startedAt: t0 })).toBe("REJECTED");
  });
});
