import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient, CommissionSource } from "@prisma/client";
import { settleCampaignSubmission } from "../src/services/campaign-funds";
import { recordCommission } from "../src/services/referrals";
import { canDecideManualDeposit } from "../src/lib/account-rules";
import { getAdvertiserWithdrawableKobo } from "../src/services/financial";

const enabled = !!process.env.TEST_DATABASE_URL;
const db = enabled ? new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL! } } }) : null;
const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
let advertiserId: string | null = null;
let referrerId: string | null = null;
let earnerId: string | null = null;
let campaignId: string | null = null;
let taskId: string | null = null;
let submissionId: string | null = null;
let manualDepositRequestId: string | null = null;
let referralId: string | null = null;
let adminAId: string | null = null;
let adminBId: string | null = null;
let holdAdvertiserId: string | null = null;
let manualLedgerId: string | null = null;

const makeUser = (name: string, type: "EARNER" | "ADVERTISER" | "ADMIN", tag: string) => db!.user.create({ data: {
  firstName: name, lastName: "PhaseThree", username: `p3_${tag}_${suffix}`.slice(0, 24),
  email: `p3_${tag}_${suffix}@example.test`, passwordHash: "integration-test-only",
  accountType: type, status: "ACTIVE", referralCode: `P3${tag}${suffix}`.slice(0, 24), signupIp: "203.0.113.10",
} });

describe.skipIf(!enabled)("Phase 3 money controls integration (TEST_DATABASE_URL only)", () => {
  beforeAll(async () => {
    const [advertiser, referrer, earner, adminA, adminB, holdAdvertiser] = await Promise.all([
      makeUser("Advertiser", "ADVERTISER", "adv"), makeUser("Referrer", "EARNER", "ref"), makeUser("Earner", "EARNER", "ear"),
      makeUser("AdminA", "ADMIN", "admA"), makeUser("AdminB", "ADMIN", "admB"), makeUser("HoldAdvertiser", "ADVERTISER", "hold"),
    ]);
    advertiserId = advertiser.id; referrerId = referrer.id; earnerId = earner.id; adminAId = adminA.id; adminBId = adminB.id; holdAdvertiserId = holdAdvertiser.id;
    const referral = await db!.referral.create({ data: { referrerId: referrer.id, referredUserId: advertiser.id, referralCodeUsed: referrer.referralCode, flagged: true } });
    referralId = referral.id;
    const campaign = await db!.campaign.create({ data: {
      advertiserId: advertiser.id, title: "Phase 3 commission test", platform: "INSTAGRAM", engagementType: "LIKES",
      targetUrl: "https://instagram.com/example", quantity: 2, unitPriceKobo: 10_000, earnerRewardKobo: 7_000,
      budgetKobo: 20_000, fundedKobo: 20_000, status: "ACTIVE",
    } });
    campaignId = campaign.id;
    const task = await db!.task.create({ data: {
      title: "Phase 3 task", platform: "INSTAGRAM", engagementType: "LIKES", targetUrl: "https://instagram.com/example",
      instructions: "Integration test", rewardKobo: 7_000, campaignId: campaign.id,
    } });
    taskId = task.id;
    const submission = await db!.taskSubmission.create({ data: { taskId: task.id, userId: earner.id, rewardKobo: 7_000 } });
    submissionId = submission.id;
    const request = await db!.manualDepositRequest.create({ data: {
      advertiserId: advertiser.id, amountKobo: 25_000, externalReference: `P3_MANUAL_${suffix}`,
      note: "Test transfer confirmation", requestedById: adminA.id,
    } });
    manualDepositRequestId = request.id;
  });

  afterAll(async () => {
    if (!db) return;
    if (manualLedgerId) await db.walletTransaction.deleteMany({ where: { id: manualLedgerId } });
    if (holdAdvertiserId) await db.walletTransaction.deleteMany({ where: { userId: holdAdvertiserId } });
    if (manualDepositRequestId) await db.manualDepositRequest.deleteMany({ where: { id: manualDepositRequestId } });
    if (submissionId) await db.taskSubmission.deleteMany({ where: { id: submissionId } });
    if (taskId) await db.task.deleteMany({ where: { id: taskId } });
    if (campaignId) await db.campaign.deleteMany({ where: { id: campaignId } });
    if (advertiserId) {
      await db.referralCommission.deleteMany({ where: { referralId: referralId! } });
      await db.referral.deleteMany({ where: { referredUserId: advertiserId } });
    }
    const ids = [advertiserId, referrerId, earnerId, adminAId, adminBId, holdAdvertiserId].filter((v): v is string => !!v);
    if (ids.length) await db.user.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
  });

  it("requires a different admin to decide a manual deposit request", async () => {
    expect(canDecideManualDeposit(adminAId!, adminAId!)).toBe(false);
    expect(canDecideManualDeposit(adminAId!, adminBId!)).toBe(true);
    const request = await db!.manualDepositRequest.findUniqueOrThrow({ where: { id: manualDepositRequestId! } });
    const sameAdmin = await db!.manualDepositRequest.updateMany({ where: { id: request.id, status: "PENDING", requestedById: { not: adminAId! } }, data: { status: "APPROVED" } });
    expect(sameAdmin.count).toBe(0);
    await db!.$transaction(async tx => {
      const claimed = await tx.manualDepositRequest.updateMany({ where: { id: request.id, status: "PENDING", requestedById: { not: adminBId! } }, data: { status: "APPROVED", decidedById: adminBId, decidedAt: new Date() } });
      expect(claimed.count).toBe(1);
      const ledger = await tx.walletTransaction.create({ data: { userId: advertiserId!, type: "DEPOSIT", status: "COMPLETED", amountKobo: request.amountKobo, reference: `MANUAL_DEP_${request.externalReference}`, description: "Integration test manual deposit" } });
      manualLedgerId = ledger.id;
      await tx.manualDepositRequest.update({ where: { id: request.id }, data: { walletTransactionId: ledger.id } });
    });
    expect(await db!.walletTransaction.count({ where: { id: manualLedgerId! } })).toBe(1);
    const replay = await db!.manualDepositRequest.updateMany({ where: { id: request.id, status: "PENDING" }, data: { status: "APPROVED" } });
    expect(replay.count).toBe(0);
    expect(await db!.walletTransaction.count({ where: { reference: `MANUAL_DEP_${request.externalReference}` } })).toBe(1);
  });

  it("holds only advertiser deposits made inside the configured 14-day window", async () => {
    await db!.walletTransaction.createMany({ data: [
      { userId: holdAdvertiserId!, type: "DEPOSIT", status: "COMPLETED", amountKobo: 3_000, reference: `P3_OLD_${suffix}`, description: "Old deposit", createdAt: new Date(Date.now() - 20 * 86_400_000) },
      { userId: holdAdvertiserId!, type: "DEPOSIT", status: "COMPLETED", amountKobo: 5_000, reference: `P3_RECENT_${suffix}`, description: "Recent deposit", createdAt: new Date(Date.now() - 2 * 86_400_000) },
    ] });
    expect(await getAdvertiserWithdrawableKobo(holdAdvertiserId!, db!)).toBe(3_000);
  });

  it("creates advertiser commission only on approved delivered spend and never on deposits", async () => {
    await db!.$transaction(async tx => settleCampaignSubmission(tx, { id: submissionId!, taskId: taskId! }, false));
    const beforeApproval = await db!.referralCommission.count({ where: { referralId: referralId! } });
    expect(beforeApproval).toBe(0);
    await db!.$transaction(async tx => settleCampaignSubmission(tx, { id: submissionId!, taskId: taskId! }, true));
    const commission = await db!.referralCommission.findFirstOrThrow({ where: { referralId: referralId!, source: CommissionSource.ADVERTISER_SPEND } });
    expect(commission.baseAmountKobo).toBe(10_000);
    expect(commission.amountKobo).toBe(Math.floor(10_000 * commission.rateBps / 10_000));
    expect(commission.note).toContain("same IP");
    const depositCommission = await db!.$transaction(tx => recordCommission(tx, {
      referredUserId: advertiserId!, source: CommissionSource.ADVERTISER_DEPOSIT,
      sourceEntityId: `P3_DEPOSIT_EVENT_${suffix}`, baseAmountKobo: 100_000,
    }));
    expect(depositCommission).toBeNull();
  });
});
