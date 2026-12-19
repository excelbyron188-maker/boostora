import { describe, expect, it, vi } from "vitest";
import { notify, NOTIFICATION_ENTITY_TYPES } from "../src/services/notifications";

function notificationDb(create: ReturnType<typeof vi.fn>) {
  return {
    user: { findUnique: vi.fn().mockResolvedValue(null) },
    notificationPreference: {
      findUnique: vi.fn().mockResolvedValue({
        inAppEnabled: true, emailEnabled: false, securityEmail: false, walletEmail: false,
        campaignEmail: false, supportEmail: false, taskEmail: false,
      }),
    },
    notification: { create },
    emailOutbox: { create: vi.fn() },
  };
}

describe("notify", () => {
  it("passes the optional record pointer straight through and changes nothing else", async () => {
    const create = vi.fn().mockResolvedValue({ id: "n1" });
    const db = notificationDb(create);
    await notify(db as never, { userId: "u1", category: "SUPPORT", title: "t", message: "m", entityType: "SupportTicket", entityId: "tk1" });
    expect(create).toHaveBeenCalledWith({ data: { userId: "u1", category: "SUPPORT", title: "t", message: "m", entityType: "SupportTicket", entityId: "tk1" } });
  });
  it("still works with no pointer (every older caller)", async () => {
    const create = vi.fn().mockResolvedValue({ id: "n2" });
    const db = notificationDb(create);
    await notify(db as never, { userId: "u1", category: "TASK", title: "t", message: "m" });
    expect(create).toHaveBeenCalledWith({ data: { userId: "u1", category: "TASK", title: "t", message: "m" } });
  });
  it("only allows record types the frontend has a screen for", () => { expect([...NOTIFICATION_ENTITY_TYPES]).toEqual(["Campaign", "SupportTicket"]); });
});
