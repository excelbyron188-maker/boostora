import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { getAdvertiserWithdrawableKobo } from "../src/services/financial";

const integrationEnabled = !!process.env.TEST_DATABASE_URL;
const db = integrationEnabled
  ? new PrismaClient({ datasources: { db: { url: process.env.TEST_DATABASE_URL! } } })
  : null;
const suffix = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
let userId: string | null = null;
let bankAccountId: string | null = null;
let withdrawalId: string | null = null;

describe.skipIf(!integrationEnabled)("advertiser withdrawal reservation integration", () => {
  beforeAll(async () => {
    const user = await db!.user.create({ data: {
      firstName: "Phase", lastName: "One", username: `phase1_${suffix}`,
      email: `phase1_${suffix}@example.test`, passwordHash: "integration-test-only",
      accountType: "ADVERTISER", status: "ACTIVE", referralCode: `P1${suffix}`,
    } });
    userId = user.id;
    const bank = await db!.bankAccount.create({ data: {
      userId, bankCode: "TEST", bankName: "Test Bank", accountNumberEnc: "test-ciphertext",
      accountNumberLast4: "1234", accountName: "Phase One Test", verifiedAt: new Date(),
    } });
    bankAccountId = bank.id;
    await db!.walletTransaction.create({ data: {
      userId, type: "DEPOSIT", status: "COMPLETED", amountKobo: 100_000,
      reference: `P1_DEPOSIT_${suffix}`, description: "Integration test funding",
      createdAt: new Date(Date.now() - 20 * 86_400_000), // outside the default 14-day advertiser deposit hold
    } });
    const withdrawal = await db!.withdrawal.create({ data: {
      userId, bankAccountId, amountKobo: 40_000, feeKobo: 0,
      reference: `P1_WITHDRAWAL_${suffix}`, idempotencyKey: `phase1_${suffix}`,
      status: "PENDING",
    } });
    withdrawalId = withdrawal.id;
  });

  afterAll(async () => {
    if (withdrawalId) await db!.withdrawal.deleteMany({ where: { id: withdrawalId } });
    if (userId) {
      await db!.walletTransaction.deleteMany({ where: { userId } });
      await db!.bankAccount.deleteMany({ where: { userId } });
      await db!.user.deleteMany({ where: { id: userId } });
    }
    await db!.$disconnect();
  });

  it("keeps advertiser funds reserved while pending and after admin approval", async () => {
    expect(await getAdvertiserWithdrawableKobo(userId!, db!)).toBe(60_000);
    await db!.withdrawal.update({ where: { id: withdrawalId! }, data: { status: "APPROVED" } });
    expect(await getAdvertiserWithdrawableKobo(userId!, db!)).toBe(60_000);
  });

  it("releases the reservation only after the admin rejects the request", async () => {
    await db!.withdrawal.update({ where: { id: withdrawalId! }, data: { status: "REJECTED" } });
    expect(await getAdvertiserWithdrawableKobo(userId!, db!)).toBe(100_000);
  });
});
