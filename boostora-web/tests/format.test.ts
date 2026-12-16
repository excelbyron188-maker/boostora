import { describe, expect, it } from "vitest";
import { deviceFromUserAgent, formatDate, isCredit, platformLabel, timeAgo, txLabel } from "../src/lib/format";

describe("format", () => {
  const now = Date.parse("2026-03-10T12:00:00Z");
  it("timeAgo", () => {
    expect(timeAgo("2026-03-10T11:59:40Z", now)).toBe("just now");
    expect(timeAgo("2026-03-10T11:55:00Z", now)).toBe("5 min ago");
    expect(timeAgo("2026-03-10T09:00:00Z", now)).toBe("3 h ago");
    expect(timeAgo("2026-03-08T12:00:00Z", now)).toBe("2 d ago");
    expect(timeAgo("garbage", now)).toBe("—");
  });
  it("labels", () => {
    expect(platformLabel("TIKTOK")).toBe("TikTok");
    expect(platformLabel("NEWTHING")).toBe("NEWTHING");
    expect(txLabel("TASK_REWARD")).toBe("Task reward");
    expect(txLabel("SOMETHING_NEW")).toBe("Something new");
  });
  it("credit vs debit", () => {
    expect(isCredit("TASK_REWARD", 100)).toBe(true);
    expect(isCredit("REFERRAL_REWARD", 100)).toBe(true);
    expect(isCredit("WITHDRAWAL", 100)).toBe(false);
    expect(isCredit("CAMPAIGN_DEBIT", 100)).toBe(false);
    expect(isCredit("ADJUSTMENT", -100)).toBe(false);
  });
  it("dates and devices", () => {
    expect(formatDate(null)).toBe("—");
    expect(formatDate("bad")).toBe("—");
    expect(deviceFromUserAgent("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36")).toBe("Chrome on Android");
    expect(deviceFromUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit Version/17.0 Mobile Safari/604.1")).toBe("Safari on iOS");
    expect(deviceFromUserAgent(null)).toBe("Unknown device");
  });
});
