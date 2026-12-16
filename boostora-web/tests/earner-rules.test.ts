import { describe, expect, it } from "vitest";
import { checkBankForm, checkImageFile, checkProofInput, checkSocialForm, checkWithdrawal, contactHref, formatCountdown, newIdempotencyKey, normalizeUsername, proofFieldsFor, secondsUntil } from "../src/lib/earner-rules";

describe("proof fields and checks", () => {
  it("shows the inputs each proof type allows", () => {
    expect(proofFieldsFor("SCREENSHOT")).toMatchObject({ screenshot: true, username: false, link: false });
    expect(proofFieldsFor("USERNAME")).toMatchObject({ screenshot: false, username: true, link: false });
    expect(proofFieldsFor("LINK")).toMatchObject({ screenshot: false, username: false, link: true });
    expect(proofFieldsFor("ANY")).toMatchObject({ screenshot: true, username: true, link: true });
    expect(proofFieldsFor("SCREENSHOT_OR_USERNAME")).toMatchObject({ screenshot: true, username: true, link: false });
  });
  it("requires the right proof", () => {
    expect(checkProofInput("SCREENSHOT", { username: "ada", link: "", hasFile: false })).not.toBeNull();
    expect(checkProofInput("SCREENSHOT", { username: "", link: "", hasFile: true })).toBeNull();
    expect(checkProofInput("USERNAME", { username: "", link: "", hasFile: true })).not.toBeNull();
    expect(checkProofInput("USERNAME", { username: "@Ada_99", link: "", hasFile: false })).toBeNull();
    expect(checkProofInput("LINK", { username: "", link: "http://x.com/a", hasFile: false })).not.toBeNull();
    expect(checkProofInput("LINK", { username: "", link: "https://x.com/a", hasFile: false })).toBeNull();
    expect(checkProofInput("SCREENSHOT_OR_USERNAME", { username: "", link: "", hasFile: false })).not.toBeNull();
    expect(checkProofInput("SCREENSHOT_OR_USERNAME", { username: "has space", link: "", hasFile: false })).not.toBeNull();
    expect(checkProofInput("ANY", { username: "", link: "https://t.co/z", hasFile: false })).toBeNull();
  });
  it("normalises usernames like the API", () => { expect(normalizeUsername("  @@Ada.Obi ")).toBe("ada.obi"); });
});

describe("images", () => {
  it("accepts png/jpeg/webp within the limit", () => {
    expect(checkImageFile({ type: "image/png", size: 1000 })).toBeNull();
    expect(checkImageFile({ type: "image/jpeg", size: 1_999_999 })).toBeNull();
    expect(checkImageFile({ type: "image/webp", size: 10 })).toBeNull();
  });
  it("rejects other types, empty and oversize files", () => {
    expect(checkImageFile({ type: "image/gif", size: 10 })).not.toBeNull();
    expect(checkImageFile({ type: "application/pdf", size: 10 })).not.toBeNull();
    expect(checkImageFile({ type: "image/png", size: 0 })).not.toBeNull();
    expect(checkImageFile({ type: "image/png", size: 2_000_001 })).toContain("2 MB");
  });
});

describe("countdowns", () => {
  const now = Date.parse("2026-01-01T10:00:00Z");
  it("counts whole seconds and never goes negative", () => {
    expect(secondsUntil("2026-01-01T10:00:10Z", now)).toBe(10);
    expect(secondsUntil("2026-01-01T10:00:00.400Z", now)).toBe(1);
    expect(secondsUntil("2026-01-01T09:59:00Z", now)).toBe(0);
    expect(secondsUntil(null, now)).toBe(0);
    expect(secondsUntil("not a date", now)).toBe(0);
  });
  it("formats", () => {
    expect(formatCountdown(7)).toBe("0:07");
    expect(formatCountdown(125)).toBe("2:05");
    expect(formatCountdown(3725)).toBe("1:02:05");
    expect(formatCountdown(-5)).toBe("0:00");
  });
});

describe("withdrawal check", () => {
  const base = { availableKobo: 1_000_000, minKobo: 500_000, bankAccountId: "b1" };
  it("accepts a valid amount and returns integer kobo", () => {
    expect(checkWithdrawal({ ...base, amount: "5,000" })).toEqual({ ok: true, amountKobo: 500_000 });
    expect(checkWithdrawal({ ...base, amount: "7500.50" })).toEqual({ ok: true, amountKobo: 750_050 });
    expect(checkWithdrawal({ ...base, amount: "10000" })).toEqual({ ok: true, amountKobo: 1_000_000 });
  });
  it("rejects bad input", () => {
    expect(checkWithdrawal({ ...base, amount: "" }).ok).toBe(false);
    expect(checkWithdrawal({ ...base, amount: "abc" }).ok).toBe(false);
    expect(checkWithdrawal({ ...base, amount: "0" }).ok).toBe(false);
    expect(checkWithdrawal({ ...base, amount: "10.999" }).ok).toBe(false);
    expect(checkWithdrawal({ ...base, amount: "4999.99" }).ok).toBe(false);
    expect(checkWithdrawal({ ...base, amount: "10000.01" }).ok).toBe(false);
    expect(checkWithdrawal({ ...base, amount: "6000", bankAccountId: "" }).ok).toBe(false);
  });
});

describe("forms", () => {
  it("bank form", () => {
    expect(checkBankForm({ bankCode: "058", accountNumber: "0123456789", accountName: "Ada Obi" })).toEqual({});
    expect(Object.keys(checkBankForm({ bankCode: "", accountNumber: "12345", accountName: "A" })).sort()).toEqual(["accountName", "accountNumber", "bank"]);
    expect(checkBankForm({ bankCode: "058", accountNumber: "01234567890", accountName: "Ada Obi" }).accountNumber).toBeTruthy();
  });
  it("social form", () => {
    expect(checkSocialForm({ username: "@Ada.Obi", profileUrl: "" })).toEqual({});
    expect(checkSocialForm({ username: "a", profileUrl: "" }).username).toBeTruthy();
    expect(checkSocialForm({ username: "bad name", profileUrl: "" }).username).toBeTruthy();
    expect(checkSocialForm({ username: "ada", profileUrl: "http://x.com/ada" }).profileUrl).toBeTruthy();
    expect(checkSocialForm({ username: "ada", profileUrl: "https://x.com/ada" })).toEqual({});
  });
});

describe("misc", () => {
  it("idempotency keys are valid for the API and unique", () => {
    const a = newIdempotencyKey(), b = newIdempotencyKey();
    expect(/^[A-Za-z0-9_-]{8,100}$/.test(a)).toBe(true);
    expect(a === b).toBe(false);
  });
  it("contact links", () => {
    expect(contactHref("email", "help@boostora.com")).toBe("mailto:help@boostora.com");
    expect(contactHref("email", "not an email")).toBeNull();
    expect(contactHref("whatsapp", "+234 801 234 5678")).toBe("https://wa.me/2348012345678");
    expect(contactHref("telegram", "@boostora_help")).toBe("https://t.me/boostora_help");
    expect(contactHref("telegram", "https://t.me/boostora")).toBe("https://t.me/boostora");
    expect(contactHref("telegram", "javascript:alert(1)")).toBeNull();
    expect(contactHref("whatsapp", "")).toBeNull();
  });
});
