import { describe, expect, it } from "vitest";
import { canAdvertiserPerformCampaignAction } from "../src/lib/campaign-access-rules";

describe("restricted advertiser campaign actions", () => {
  it.each(["CREATE", "SUBMIT", "INCREASE", "RESUME"] as const)("blocks %s while restricted", action => {
    expect(canAdvertiserPerformCampaignAction("RESTRICTED", action)).toBe(false);
  });
  it.each(["PAUSE", "STOP", "CANCEL"] as const)("allows %s to reduce exposure or return unspent funds", action => {
    expect(canAdvertiserPerformCampaignAction("RESTRICTED", action)).toBe(true);
  });
  it("allows all actions for active advertisers", () => {
    for (const action of ["CREATE", "SUBMIT", "INCREASE", "RESUME", "PAUSE", "STOP", "CANCEL"] as const) expect(canAdvertiserPerformCampaignAction("ACTIVE", action)).toBe(true);
  });
});
