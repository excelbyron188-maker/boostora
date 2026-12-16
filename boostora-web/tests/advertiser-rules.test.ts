import { describe, expect, it } from "vitest";
import { availableActions, canIncrease, checkCreateForm, eventLabel, parseQuantity } from "../src/lib/advertiser-rules";

describe("parseQuantity", () => {
  it("accepts whole numbers with commas", () => expect(parseQuantity("1,000", 10, 5000)).toBe(1000));
  it("rejects decimals, blanks, text and out-of-range", () => {
    for (const v of ["", "12.5", "abc", "-4", "5", "6000"]) expect(parseQuantity(v, 10, 5000)).toBeNull();
  });
});

describe("availableActions", () => {
  const base = { completedCount: 0, spentKobo: 0 };
  it("active campaign can pause, stop or cancel when nothing is delivered", () => expect(availableActions({ ...base, status: "ACTIVE" })).toEqual(["PAUSE", "STOP", "CANCEL"]));
  it("delivered campaign cannot be cancelled", () => expect(availableActions({ status: "ACTIVE", completedCount: 3, spentKobo: 0 })).toEqual(["PAUSE", "STOP"]));
  it("paused campaign can resume", () => expect(availableActions({ ...base, status: "PAUSED" })).toContain("RESUME"));
  it("finished campaigns have no actions", () => { for (const s of ["COMPLETED", "STOPPED", "REJECTED", "CANCELLED"] as const) expect(availableActions({ ...base, status: s })).toEqual([]); });
  it("drafts are submitted, not cancelled", () => expect(availableActions({ ...base, status: "DRAFT" })).toEqual([]));
  it("quantity can be increased only while open", () => { expect(canIncrease("ACTIVE")).toBe(true); expect(canIncrease("COMPLETED")).toBe(false); expect(canIncrease("DRAFT")).toBe(false); });
});

describe("checkCreateForm", () => {
  const ok = { platform: "INSTAGRAM", engagementType: "LIKES", quantity: "100", title: "My post", targetUrl: "https://www.instagram.com/p/abc/" };
  it("passes a valid form", () => expect(checkCreateForm(ok, { min: 10, max: 1000 })).toEqual({}));
  it("rejects http and wrong-platform links", () => {
    expect(checkCreateForm({ ...ok, targetUrl: "http://instagram.com/p/a" }, null).targetUrl).toBeTruthy();
    expect(checkCreateForm({ ...ok, targetUrl: "https://tiktok.com/@a" }, null).targetUrl).toBeTruthy();
  });
  it("flags short name and bad quantity", () => { const e = checkCreateForm({ ...ok, title: "ab", quantity: "5" }, { min: 10, max: 1000 }); expect(e.title).toBeTruthy(); expect(e.quantity).toBeTruthy(); });
});

describe("eventLabel", () => { it("labels known and unknown events", () => { expect(eventLabel("QUANTITY_INCREASED")).toBe("Quantity increased"); expect(eventLabel("SOMETHING_NEW")).toBe("Something new"); }); });
