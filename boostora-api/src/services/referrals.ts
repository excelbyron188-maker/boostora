import { CommissionSource, Prisma } from "@prisma/client";
import { getSetting } from "./settings";
import { calculateCommissionKobo } from "../lib/pure";
import { cappedCommissionKobo } from "../lib/account-rules";

export type Tx = Prisma.TransactionClient;

/** Records an idempotent pending commission. A referrer advisory lock serialises the daily cap. */
export async function recordCommission(tx: Tx, input: {
  referredUserId: string; source: CommissionSource; sourceEntityId: string; baseAmountKobo: number;
}) {
  const existing = await tx.referralCommission.findUnique({ where: { source_sourceEntityId: { source: input.source, sourceEntityId: input.sourceEntityId } } });
  if (existing) return existing;
  // Legacy enum value is retained for history only. New deposit events must never earn commission.
  if (input.source === CommissionSource.ADVERTISER_DEPOSIT) return null;
  const referral = await tx.referral.findUnique({
    where: { referredUserId: input.referredUserId },
    include: { referrer: { select: { signupIp: true } }, referredUser: { select: { signupIp: true } } },
  });
  if (!referral || referral.referrerId === input.referredUserId) return null;
  const rateBps = input.source === CommissionSource.EARNER_TASK_REWARD
    ? getSetting("REFERRAL_EARNER_COMMISSION_BPS") : getSetting("REFERRAL_ADVERTISER_COMMISSION_BPS");
  const calculatedKobo = calculateCommissionKobo(input.baseAmountKobo, rateBps);
  if (calculatedKobo <= 0) return null;

  // Transaction-scoped lock avoids concurrent approved engagements exceeding one referrer's daily cap.
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${referral.referrerId}))`;
  const now = new Date();
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const daily = await tx.referralCommission.aggregate({ where: { referrerId: referral.referrerId, createdAt: { gte: dayStart }, status: { not: "CANCELLED" } }, _sum: { amountKobo: true } });
  const cap = getSetting("REFERRAL_MAX_COMMISSION_PER_DAY_KOBO");
  const amountKobo = cappedCommissionKobo(calculatedKobo, daily._sum.amountKobo ?? 0, cap);
  if (amountKobo <= 0) return null;
  const sameSignupIp = referral.flagged || (!!referral.referrer.signupIp && !!referral.referredUser.signupIp && referral.referrer.signupIp === referral.referredUser.signupIp);
  const note = sameSignupIp ? "WARNING: referrer and referred user signed up from the same IP. Review before payment." : amountKobo < calculatedKobo ? "Commission reduced to the referrer's daily cap." : null;
  return tx.referralCommission.create({ data: {
    referralId: referral.id, referrerId: referral.referrerId, source: input.source,
    sourceEntityId: input.sourceEntityId, baseAmountKobo: input.baseAmountKobo,
    rateBps, amountKobo, note,
  } });
}
