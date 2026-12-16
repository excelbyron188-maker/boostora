import { describe, expect, it } from "vitest";
import { isSignedInArea, shouldShowCookieNotice } from "../src/lib/cookie-notice";

describe("cookie notice", () => {
  it("shows on public and sign-in pages until it has been seen", () => {
    for (const p of ["/", "/login", "/register", "/faq", "/privacy"]) expect(shouldShowCookieNotice(p, null)).toBe(true);
  });
  it("never shows once seen", () => { expect(shouldShowCookieNotice("/", "2026-12-13T00:00:00Z")).toBe(false); });
  it("stays out of the signed-in areas that have a fixed bottom bar", () => {
    for (const p of ["/earner", "/earner/tasks", "/advertiser/create", "/admin/users"]) expect(shouldShowCookieNotice(p, null)).toBe(false);
  });
  it("does not confuse similar public paths with signed-in areas", () => {
    expect(isSignedInArea("/earners")).toBe(false);
    expect(isSignedInArea("/advertisers")).toBe(false);
    expect(isSignedInArea(null)).toBe(false);
  });
});
