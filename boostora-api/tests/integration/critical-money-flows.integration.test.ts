import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountType, CommissionSource, PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";

const providerMocks = vi.hoisted(() => ({ payment: null as any, payout: null as any }));
vi.mock("../../src/integrations/registry", () => ({
  getPaymentProvider: () => providerMocks.payment,
  getPayoutProvider: () => providerMocks.payout,
}));

import { prisma } from "../../src/lib/prisma";
import { lockUser, getFinancialPosition, getAdvertiserWithdrawableKobo } from "../../src/services/financial";
import { encryptAccountNumber } from "../../src/services/bank-crypto";
import { processKorapayWebhook } from "../../src/services/korapay-deposits";
import { initiateKorapayPayout, markKorapayPayoutNotSent, processKorapayPayoutWebhook } from "../../src/services/korapay-payouts";
import { settleCampaignSubmission } from "../../src/services/campaign-funds";
import { applyCampaignAction } from "../../src/services/campaign-lifecycle";
import { canDecideManualDeposit } from "../../src/lib/account-rules";
import { canAdvertiserPerformCampaignAction } from "../../src/lib/campaign-access-rules";
import { requireUnrestricted } from "../../src/middleware/auth";
import type { Request, Response } from "express";

const db = prisma as PrismaClient;
const tag = () => randomUUID().replace(/-/g, "").slice(0, 12).toLowerCase();

async function makeUser(type: AccountType = "ADVERTISER", status: any = "ACTIVE") {
  const id = tag();
  return db.user.create({ data: {
    firstName: "Boostora", lastName: "Integration",
    username: `it_${id}`, email: `it_${id}@example.test`, passwordHash: "integration-only-not-a-real-hash",
    accountType: type, status, emailVerifiedAt: new Date(), referralCode: `IT${id.toUpperCase()}`,
    signupIp: "192.0.2.10",
  } });
}

async function makeBank(userId: string) {
  return db.bankAccount.create({ data: {
    userId, bankCode: "TEST", bankName: "Integration Bank",
    accountNumberEnc: encryptAccountNumber("0123456789"), accountNumberLast4: "6789",
    accountName: "Boostora Integration", verifiedAt: new Date(), nameMatchStatus: "MATCH",
  } });
}

async function makeWithdrawal(userId: string, bankAccountId: string, options: Record<string, any> = {}) {
  return db.withdrawal.create({ data: {
    userId, bankAccountId, amountKobo: 10_000, feeKobo: 0,
    reference: `IT_WD_${tag()}`, idempotencyKey: `IT_IDEM_${tag()}`,
    status: "APPROVED", payoutState: "NOT_SUBMITTED", ...options,
  } });
}

describe("Boostora critical money-flow PostgreSQL integration", () => {
  beforeEach(() => {
    providerMocks.payment = null;
    providerMocks.payout = null;
  });


  it("allows only one of two simultaneous withdrawals against the same balance", async () => {
    const user = await makeUser();
    const bank = await makeBank(user.id);
    await db.walletTransaction.create({ data: { userId: user.id, type: "DEPOSIT", status: "COMPLETED", amountKobo: 10_000, reference: `IT_FUND_${tag()}`, description: "Concurrency test funding" } });

    const attempt = (suffix: string) => db.$transaction(async tx => {
      await lockUser(tx, user.id);
      const position = await getFinancialPosition(user.id, tx);
      if (position.availableBalanceKobo < 8_000) throw new Error("INSUFFICIENT_BALANCE");
      return tx.withdrawal.create({ data: {
        userId: user.id, bankAccountId: bank.id, amountKobo: 8_000, feeKobo: 0,
        reference: `IT_CONCURRENT_${suffix}_${tag()}`, idempotencyKey: `IT_CONCURRENT_IDEM_${suffix}_${tag()}`,
        status: "PENDING",
      } });
    });
    const results = await Promise.allSettled([attempt("A"), attempt("B")]);
    expect(results.filter(result => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter(result => result.status === "rejected")).toHaveLength(1);
    expect(await db.withdrawal.count({ where: { userId: user.id, status: "PENDING" } })).toBe(1);
  });

  it("credits a Korapay deposit once when the same webhook is delivered twice", async () => {
    const user = await makeUser();
    const reference = `IT_DEP_${tag()}`;
    await db.depositIntent.create({ data: { userId: user.id, reference, expectedAmountKobo: 25_000, status: "PENDING", expiresAt: new Date(Date.now() + 60 * 60_000) } });
    const event = { eventId: `event_${tag()}`, eventType: "charge.success", reference, providerReference: "provider-charge-1", amountKobo: 25_000, currency: "NGN", paid: true };
    providerMocks.payment = {
      name: "korapay", parseWebhook: () => event, verifyWebhookSignature: () => true,
      verifyTransaction: async () => ({ reference, providerReference: "provider-charge-1", amountKobo: 25_000, currency: "NGN", paid: true }),
    };
    const raw = Buffer.from("signed integration event");
    const first = await processKorapayWebhook(raw, "valid-signature");
    const second = await processKorapayWebhook(raw, "valid-signature");
    expect(first).toMatchObject({ accepted: true, credited: true });
    expect(second).toMatchObject({ accepted: true, duplicate: true });
    expect(await db.walletTransaction.count({ where: { reference: `DEP-korapay-${reference}` } })).toBe(1);
    expect((await db.depositIntent.findUniqueOrThrow({ where: { reference } })).status).toBe("COMPLETED");
  });

  it("keeps a payout PROCESSING when create succeeds but immediate verification returns 404", async () => {
    const user = await makeUser();
    const bank = await makeBank(user.id);
    const withdrawal = await makeWithdrawal(user.id, bank.id);
    const notFound = Object.assign(new Error("not indexed yet"), { statusCode: 404 });
    providerMocks.payout = {
      getAvailableBalance: async () => 1_000_000,
      createPayout: async () => ({ providerReference: "KORA_ACCEPTED_1", accepted: true, status: "processing", feeKobo: 0 }),
      verifyPayout: async () => { throw notFound; },
    };
    const result = await initiateKorapayPayout(withdrawal.id, "integration-admin");
    const updated = await db.withdrawal.findUniqueOrThrow({ where: { id: withdrawal.id } });
    expect(result).toMatchObject({ status: "PROCESSING", pending: true, outcomeUnknown: false });
    expect(updated.status).toBe("PROCESSING");
    expect(updated.payoutState).toBe("ACCEPTED");
    expect(await db.walletTransaction.count({ where: { relatedEntityId: withdrawal.id, type: "WITHDRAWAL" } })).toBe(0);
    expect(await db.notification.count({ where: { userId: user.id, title: "Withdrawal could not be submitted" } })).toBe(0);
  });

  it("applies a late verified payout success after FAILED once, even when the webhook repeats", async () => {
    const user = await makeUser();
    const admin = await makeUser(AccountType.ADMIN);
    const bank = await makeBank(user.id);
    const withdrawal = await makeWithdrawal(user.id, bank.id, { status: "FAILED", payoutState: "FAILED" });
    const event = { eventId: `payout_event_${tag()}`, eventType: "transfer.success", reference: withdrawal.reference, amountKobo: withdrawal.amountKobo, feeKobo: 0, currency: "NGN", status: "success" };
    providerMocks.payout = {
      parsePayoutWebhook: () => event, verifyPayoutWebhookSignature: () => true,
      verifyPayout: async () => ({ reference: withdrawal.reference, amountKobo: withdrawal.amountKobo, feeKobo: 0, currency: "NGN", paid: true, failed: false, pending: false }),
    };
    const raw = Buffer.from("signed late success");
    const first = await processKorapayPayoutWebhook(raw, "valid-signature");
    const second = await processKorapayPayoutWebhook(raw, "valid-signature");
    expect(first).toMatchObject({ accepted: true, status: "PAID" });
    expect(second).toMatchObject({ accepted: true, duplicate: true });
    expect((await db.withdrawal.findUniqueOrThrow({ where: { id: withdrawal.id } })).status).toBe("PAID");
    expect(await db.walletTransaction.count({ where: { reference: `${withdrawal.reference}_DEBIT` } })).toBe(1);
    expect(await db.fraudFlag.count({ where: { dedupeKey: `LATE_PAYOUT_AFTER_RELEASE_${withdrawal.id}` } })).toBe(1);
    expect(await db.notification.count({ where: { userId: admin.id, title: "URGENT: Late Korapay payout success" } })).toBe(1);
  });

  it("refuses a manual-deposit decision by the same administrator who requested it", async () => {
    const advertiser = await makeUser();
    const admin = await makeUser(AccountType.ADMIN);
    const request = await db.manualDepositRequest.create({ data: {
      advertiserId: advertiser.id, amountKobo: 15_000, externalReference: `IT_MANUAL_${tag()}`,
      note: "Test transfer proof", requestedById: admin.id,
    } });
    expect(canDecideManualDeposit(request.requestedById, admin.id)).toBe(false);
    const claimed = await db.manualDepositRequest.updateMany({ where: { id: request.id, status: "PENDING", requestedById: { not: admin.id } }, data: { status: "APPROVED", decidedById: admin.id } });
    expect(claimed.count).toBe(0);
    expect((await db.manualDepositRequest.findUniqueOrThrow({ where: { id: request.id } })).status).toBe("PENDING");
    expect(await db.walletTransaction.count({ where: { reference: `MANUAL_DEP_${request.externalReference}` } })).toBe(0);
  });

  it("enforces the advertiser recent-deposit withdrawal hold", async () => {
    const user = await makeUser();
    await db.walletTransaction.createMany({ data: [
      { userId: user.id, type: "DEPOSIT", status: "COMPLETED", amountKobo: 30_000, reference: `IT_OLD_${tag()}`, description: "Old deposit", createdAt: new Date(Date.now() - 20 * 86_400_000) },
      { userId: user.id, type: "DEPOSIT", status: "COMPLETED", amountKobo: 50_000, reference: `IT_NEW_${tag()}`, description: "Recent deposit", createdAt: new Date(Date.now() - 2 * 86_400_000) },
    ] });
    expect(await getAdvertiserWithdrawableKobo(user.id, db)).toBe(30_000);
  });

  it("blocks a high-value payout when the approving admin tries to initiate it", async () => {
    const user = await makeUser();
    const approver = await makeUser(AccountType.ADMIN);
    const bank = await makeBank(user.id);
    const withdrawal = await makeWithdrawal(user.id, bank.id, { amountKobo: 5_000_000, approvedById: approver.id });
    const createPayout = vi.fn();
    providerMocks.payout = { getAvailableBalance: async () => 10_000_000, createPayout };
    await expect(initiateKorapayPayout(withdrawal.id, approver.id)).rejects.toMatchObject({ statusCode: 403, errorCode: "SAME_ADMIN_NOT_ALLOWED" });
    expect(createPayout).not.toHaveBeenCalled();
    const unchanged = await db.withdrawal.findUniqueOrThrow({ where: { id: withdrawal.id } });
    expect(unchanged.status).toBe("APPROVED");
    expect(unchanged.payoutState).toBe("NOT_SUBMITTED");
    expect(unchanged.payoutInitiatedById).toBeNull();
  });

  it("allows a different admin to initiate a high-value payout after approval", async () => {
    const user = await makeUser();
    const approver = await makeUser(AccountType.ADMIN);
    const payoutAdmin = await makeUser(AccountType.ADMIN);
    const bank = await makeBank(user.id);
    const withdrawal = await makeWithdrawal(user.id, bank.id, { amountKobo: 5_000_000, approvedById: approver.id });
    providerMocks.payout = {
      getAvailableBalance: async () => 10_000_000,
      createPayout: async () => ({ providerReference: `KORA_${tag()}`, accepted: true, status: "processing", feeKobo: 0 }),
      verifyPayout: async () => { throw Object.assign(new Error("not indexed yet"), { statusCode: 404 }); },
    };
    const result = await initiateKorapayPayout(withdrawal.id, payoutAdmin.id);
    expect(result).toMatchObject({ status: "PROCESSING", pending: true });
    const updated = await db.withdrawal.findUniqueOrThrow({ where: { id: withdrawal.id } });
    expect(updated.approvedById).toBe(approver.id);
    expect(updated.payoutInitiatedById).toBe(payoutAdmin.id);
  });

  it("does not initiate a payout for a banned user", async () => {
    const user = await makeUser(AccountType.ADVERTISER, "BANNED");
    const bank = await makeBank(user.id);
    const withdrawal = await makeWithdrawal(user.id, bank.id);
    providerMocks.payout = { getAvailableBalance: async () => 1_000_000, createPayout: vi.fn() };
    await expect(initiateKorapayPayout(withdrawal.id, "integration-admin")).rejects.toMatchObject({ errorCode: "ACCOUNT_NOT_ACTIVE" });
    expect(providerMocks.payout.createPayout).not.toHaveBeenCalled();
    expect((await db.withdrawal.findUniqueOrThrow({ where: { id: withdrawal.id } })).status).toBe("APPROVED");
  });

  it("resolves an aged stuck payout only after a fresh provider 404", async () => {
    const user = await makeUser();
    const bank = await makeBank(user.id);
    const withdrawal = await makeWithdrawal(user.id, bank.id, {
      status: "PROCESSING", payoutState: "UNKNOWN", payoutProvider: "korapay",
      payoutSubmittedAt: new Date(Date.now() - 25 * 60 * 60_000),
    });
    providerMocks.payout = { verifyPayout: async () => { throw Object.assign(new Error("not found"), { statusCode: 404 }); } };
    const result = await markKorapayPayoutNotSent(withdrawal.id, "integration-admin", "Provider confirmed no payout exists");
    expect(result).toMatchObject({ status: "FAILED", payoutState: "FAILED" });
    expect((await db.withdrawal.findUniqueOrThrow({ where: { id: withdrawal.id } })).status).toBe("FAILED");
    expect(await db.notification.count({ where: { userId: user.id, title: "Withdrawal not sent" } })).toBe(1);
  });

  it("requires a third admin to release a high-value stuck payout", async () => {
    const user = await makeUser();
    const approver = await makeUser(AccountType.ADMIN);
    const payoutAdmin = await makeUser(AccountType.ADMIN);
    const resolver = await makeUser(AccountType.ADMIN);
    const bank = await makeBank(user.id);
    const withdrawal = await makeWithdrawal(user.id, bank.id, {
      amountKobo: 5_000_000, status: "PROCESSING", payoutState: "UNKNOWN", payoutProvider: "korapay",
      payoutSubmittedAt: new Date(Date.now() - 25 * 60 * 60_000), approvedById: approver.id, payoutInitiatedById: payoutAdmin.id,
    });
    const verifyPayout = vi.fn(async () => { throw Object.assign(new Error("not found"), { statusCode: 404 }); });
    providerMocks.payout = { verifyPayout };
    await expect(markKorapayPayoutNotSent(withdrawal.id, payoutAdmin.id, "Provider confirmed no payout exists")).rejects.toMatchObject({ statusCode: 403, errorCode: "SAME_ADMIN_NOT_ALLOWED" });
    expect(verifyPayout).not.toHaveBeenCalled();
    const result = await markKorapayPayoutNotSent(withdrawal.id, resolver.id, "Independent review confirmed no transfer exists");
    expect(result).toMatchObject({ status: "FAILED", payoutState: "FAILED" });
    expect((await db.withdrawal.findUniqueOrThrow({ where: { id: withdrawal.id } })).status).toBe("FAILED");
  });

  it("creates advertiser referral commission only after approved engagement spend", async () => {
    const referrer = await makeUser(AccountType.EARNER);
    const advertiser = await makeUser(AccountType.ADVERTISER);
    await db.referral.create({ data: { referrerId: referrer.id, referredUserId: advertiser.id, referralCodeUsed: referrer.referralCode } });
    const campaign = await db.campaign.create({ data: {
      advertiserId: advertiser.id, title: "Integration commission", platform: "INSTAGRAM", engagementType: "LIKES",
      targetUrl: "https://instagram.com/example", quantity: 2, unitPriceKobo: 10_000, earnerRewardKobo: 7_000,
      budgetKobo: 20_000, fundedKobo: 20_000, status: "ACTIVE",
    } });
    const task = await db.task.create({ data: {
      title: "Integration task", platform: "INSTAGRAM", engagementType: "LIKES", targetUrl: "https://instagram.com/example",
      instructions: "Integration test", rewardKobo: 7_000, campaignId: campaign.id,
    } });
    const submission = await db.taskSubmission.create({ data: { taskId: task.id, userId: referrer.id, rewardKobo: 7_000 } });
    await db.$transaction(tx => settleCampaignSubmission(tx, { id: submission.id, taskId: task.id }, false));
    expect(await db.referralCommission.count({ where: { source: CommissionSource.ADVERTISER_SPEND } })).toBe(0);
    await db.$transaction(tx => settleCampaignSubmission(tx, { id: submission.id, taskId: task.id }, true));
    const commission = await db.referralCommission.findFirstOrThrow({ where: { source: CommissionSource.ADVERTISER_SPEND, sourceEntityId: submission.id } });
    expect(commission.amountKobo).toBe(Math.floor(10_000 * commission.rateBps / 10_000));
    expect(await db.referralCommission.count({ where: { source: CommissionSource.ADVERTISER_DEPOSIT } })).toBe(0);
  });

  it("keeps pause, resume and stop refunds within total campaign funding", async () => {
    const advertiser = await makeUser();
    await db.walletTransaction.create({ data: { userId: advertiser.id, type: "DEPOSIT", status: "COMPLETED", amountKobo: 100_000, reference: `IT_CAMPAIGN_FUNDS_${tag()}`, description: "Campaign test funds" } });
    const campaign = await db.campaign.create({ data: {
      advertiserId: advertiser.id, title: "Refund ceiling", platform: "INSTAGRAM", engagementType: "LIKES",
      targetUrl: "https://instagram.com/example", quantity: 2, unitPriceKobo: 10_000, earnerRewardKobo: 7_000,
      budgetKobo: 20_000, fundedKobo: 20_000, status: "ACTIVE",
    } });
    const action = (name: "PAUSE" | "RESUME" | "STOP") => db.$transaction(async tx => {
      await lockUser(tx, advertiser.id);
      return applyCampaignAction(tx, { campaignId: campaign.id, advertiserId: advertiser.id, action: name, actorId: advertiser.id, byAdmin: false });
    });
    const paused = await action("PAUSE");
    expect(paused.refundedKobo).toBe(20_000);
    const resumed = await action("RESUME");
    expect(resumed.toppedUpKobo).toBe(20_000);
    const stopped = await action("STOP");
    expect(stopped.refundedKobo).toBe(20_000);
    const finalCampaign = await db.campaign.findUniqueOrThrow({ where: { id: campaign.id } });
    const refunds = await db.walletTransaction.aggregate({ where: { relatedEntityId: campaign.id, type: "REFUND", status: "COMPLETED" }, _sum: { amountKobo: true } });
    expect(refunds._sum.amountKobo ?? 0).toBeLessThanOrEqual(finalCampaign.fundedKobo);
    expect(finalCampaign.refundedKobo).toBeLessThanOrEqual(finalCampaign.fundedKobo);
  });

  it("blocks restricted advertisers from campaign creation while allowing de-risking actions", async () => {
    const restricted = await makeUser(AccountType.ADVERTISER, "RESTRICTED");
    expect(canAdvertiserPerformCampaignAction(restricted.status, "CREATE")).toBe(false);
    expect(canAdvertiserPerformCampaignAction(restricted.status, "RESUME")).toBe(false);
    expect(canAdvertiserPerformCampaignAction(restricted.status, "PAUSE")).toBe(true);
    const req = { authUser: { id: restricted.id, accountType: AccountType.ADVERTISER, status: restricted.status } } as Request;
    const json = vi.fn();
    const status = vi.fn(() => ({ json }));
    const res = { status } as unknown as Response;
    const next = vi.fn();
    requireUnrestricted(req, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(403);
  });
});
