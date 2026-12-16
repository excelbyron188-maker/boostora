import { Router } from "express";
import { getSetting } from "../services/settings";
import { z } from "zod";
import { AccountType, WithdrawalStatus } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { authenticate, requireRole, requireUnrestricted } from "../middleware/auth";
import { success, failure } from "../lib/http";
import { ACTIVE_WITHDRAWAL_STATUSES, getAdvertiserWithdrawableKobo, getAdvertiserWithdrawalHold, getFinancialPosition, lockUser, makeReference } from "../services/financial";
import { decryptAccountNumber, encryptAccountNumber } from "../services/bank-crypto";
import { notify, notifyActiveAdmins } from "../services/notifications";
import { audit } from "../services/audit";
import { rateLimit } from "../lib/rate-limit";
import { getPaymentProvider, getPayoutProvider } from "../integrations/registry";
import { reconcileKorapayDeposit, resolveKorapayDepositMismatch } from "../services/korapay-deposits";
import { initiateKorapayPayout, reconcileKorapayPayout, markKorapayPayoutNotSent } from "../services/korapay-payouts";
import { checkWithdrawalEligibility } from "../lib/payout-rules";
import { MAX_KOBO_AMOUNT } from "../lib/financial-rules";
import { bankNameMatchesUser, canDecideManualDeposit, isWithinHold } from "../lib/account-rules";
import { requireAdminPassword } from "../middleware/admin-step-up";
import { verifyUserCurrentPassword } from "../middleware/user-step-up";

export const financialRouter = Router();
const MAX_BANK_ACCOUNTS = 5;
const money = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG")}`;
const walletUserOnly = [authenticate, requireRole(AccountType.EARNER, AccountType.ADVERTISER)] as const;
const adminOnly = [authenticate, requireRole(AccountType.ADMIN)] as const;
const withdrawalLimiter = rateLimit({ name: "withdrawal", max: 10, windowMs: 60 * 60 * 1000 });
const bankChangeLimiter = rateLimit({ name: "bank-change", max: 12, windowMs: 60 * 60 * 1000 });

// Account numbers are encrypted at rest. API responses only ever carry the last four digits.
function cleanBank(a: { id: string; bankCode: string; bankName: string; accountName: string; accountNumberLast4: string; isDefault: boolean; verifiedAt: Date | null; createdAt: Date; nameMatchStatus: string }) {
  return { id: a.id, bankCode: a.bankCode, bankName: a.bankName, accountName: a.accountName, accountNumberLast4: a.accountNumberLast4, isDefault: a.isDefault, verifiedAt: a.verifiedAt, createdAt: a.createdAt, nameMatchStatus: a.nameMatchStatus };
}
const withdrawalView = (w: any) => ({
  ...w,
  bankAccount: w.bankAccount && { bankName: w.bankAccount.bankName, accountName: w.bankAccount.accountName, accountNumberLast4: w.bankAccount.accountNumberLast4 },
});

// ---------------- Earner and advertiser: verified bank accounts ----------------
const bankSchema = z.object({
  bankCode: z.string().trim().min(1).max(20),
  bankName: z.string().trim().max(80).optional(), // ignored; provider directory is authoritative
  accountNumber: z.string().trim().regex(/^\d{10}$/, "Enter a valid 10-digit account number."),
  accountName: z.string().trim().max(120).optional(), // ignored; resolved by Korapay
  isDefault: z.boolean().optional(),
  currentPassword: z.string().min(1).max(200),
});

financialRouter.get("/banks", ...walletUserOnly, async (_req, res) => {
  const provider = getPayoutProvider();
  if (!provider) return failure(res, "Bank directory is unavailable until Korapay payouts are configured.", 503, "PAYOUTS_DISABLED");
  return success(res, { items: await provider.listBanks("NG") });
});

financialRouter.post("/bank-accounts/resolve", ...walletUserOnly, requireUnrestricted, bankChangeLimiter, async (req, res) => {
  const body = z.object({ bankCode: z.string().trim().min(1).max(20), accountNumber: z.string().trim().regex(/^\d{10}$/) }).parse(req.body);
  const provider = getPayoutProvider();
  if (!provider) return failure(res, "Bank account verification is unavailable until Korapay payouts are configured.", 503, "PAYOUTS_DISABLED");
  const banks = await provider.listBanks("NG");
  if (!banks.some(bank => bank.code === body.bankCode)) return failure(res, "Choose a bank from the current bank list.", 422, "INVALID_BANK");
  const resolved = await provider.resolveBankAccount(body.bankCode, body.accountNumber);
  return success(res, { bankName: resolved.bankName, bankCode: resolved.bankCode, accountName: resolved.accountName, accountNumberLast4: resolved.accountNumber.slice(-4), verified: true }, "Bank account resolved successfully.");
});

financialRouter.get("/bank-accounts", ...walletUserOnly, async (req, res) => {
  const userId = req.authUser!.id;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { firstName: true, lastName: true } });
  const rows = await prisma.bankAccount.findMany({ where: { userId }, orderBy: { createdAt: "desc" } });
  const staleMismatchIds = rows.filter(row => row.nameMatchStatus === "MATCH" && !bankNameMatchesUser(row.accountName, user?.firstName ?? "", user?.lastName ?? "")).map(row => row.id);
  if (staleMismatchIds.length) await prisma.bankAccount.updateMany({ where: { id: { in: staleMismatchIds }, nameMatchStatus: "MATCH" }, data: { nameMatchStatus: "MISMATCH" } });
  const updated = staleMismatchIds.length ? await prisma.bankAccount.findMany({ where: { userId }, orderBy: { createdAt: "desc" } }) : rows;
  return success(res, { items: updated.map(cleanBank) });
});

financialRouter.post("/bank-accounts", ...walletUserOnly, requireUnrestricted, bankChangeLimiter, async (req, res) => {
  const data = bankSchema.parse(req.body);
  const userId = req.authUser!.id;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { emailVerifiedAt: true, status: true, firstName: true, lastName: true } });
  if (!user?.emailVerifiedAt || user.status !== "ACTIVE") return failure(res, "Verify your email and keep your account active before adding a payout account.", 403, "PAYOUT_KYC_REQUIRED");
  if (!(await verifyUserCurrentPassword(userId, data.currentPassword))) return failure(res, "Your current password is not correct.", 403, "WRONG_PASSWORD");
  const provider = getPayoutProvider();
  if (!provider) return failure(res, "Bank account verification is unavailable until Korapay payouts are configured.", 503, "PAYOUTS_DISABLED");
  const banks = await provider.listBanks("NG");
  if (!banks.some(bank => bank.code === data.bankCode)) return failure(res, "Choose a bank from the current bank list.", 422, "INVALID_BANK");
  const resolved = await provider.resolveBankAccount(data.bankCode, data.accountNumber);
  const row = await prisma.$transaction(async tx => {
    await lockUser(tx, userId);
    const count = await tx.bankAccount.count({ where: { userId } });
    if (count >= MAX_BANK_ACCOUNTS) throw Object.assign(new Error(`You can save up to ${MAX_BANK_ACCOUNTS} bank accounts.`), { statusCode: 400 });
    const makeDefault = count === 0 || data.isDefault === true; // the first account is always the default
    if (makeDefault) await tx.bankAccount.updateMany({ where: { userId }, data: { isDefault: false } });
    return tx.bankAccount.create({ data: {
      userId, bankCode: resolved.bankCode, bankName: resolved.bankName, accountName: resolved.accountName,
      accountNumberEnc: encryptAccountNumber(resolved.accountNumber), accountNumberLast4: resolved.accountNumber.slice(-4), isDefault: makeDefault, verifiedAt: new Date(), verificationProvider: "korapay",
      nameMatchStatus: bankNameMatchesUser(resolved.accountName, user.firstName, user.lastName) ? "MATCH" : "MISMATCH",
    }});
  });
  await prisma.$transaction(tx => notify(tx, { userId, category: "SECURITY", title: "Bank account added", message: `A ${row.bankName} account ending ${row.accountNumberLast4} was added. It cannot receive withdrawals until its cooling-off period ends.` })).catch(error => console.error("Bank-added notification failed", error instanceof Error ? error.message : "unknown error"));
  await audit({ actorId: userId, action: "BANK_ACCOUNT_ADDED", entityType: "BankAccount", entityId: row.id, ipAddress: req.ip, details: { nameMatchStatus: row.nameMatchStatus } });
  return success(res, cleanBank(row), "Verified bank account saved.", 201);
});


financialRouter.post("/bank-accounts/:id/verify", ...walletUserOnly, requireUnrestricted, bankChangeLimiter, async (req, res) => {
  const userId = req.authUser!.id;
  const owned = await prisma.bankAccount.findFirst({ where: { id: req.params.id, userId } });
  if (!owned) return failure(res, "Bank account not found.", 404, "BANK_ACCOUNT_NOT_FOUND");
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { firstName: true, lastName: true } });
  const provider = getPayoutProvider();
  if (!provider) return failure(res, "Bank account verification is unavailable until Korapay payouts are configured.", 503, "PAYOUTS_DISABLED");
  const resolved = await provider.resolveBankAccount(owned.bankCode, decryptAccountNumber(owned.accountNumberEnc));
  const nameMatchStatus = bankNameMatchesUser(resolved.accountName, user.firstName, user.lastName) ? "MATCH" : "MISMATCH";
  const updated = await prisma.bankAccount.update({ where: { id: owned.id }, data: { bankCode: resolved.bankCode, bankName: resolved.bankName, accountName: resolved.accountName, verifiedAt: new Date(), verificationProvider: "korapay", nameMatchStatus } });
  await audit({ actorId: userId, action: "BANK_ACCOUNT_REVERIFIED", entityType: "BankAccount", entityId: updated.id, ipAddress: req.ip });
  return success(res, cleanBank(updated), "Bank account verified with Korapay.");
});

financialRouter.patch("/bank-accounts/:id/default", ...walletUserOnly, bankChangeLimiter, async (req, res) => {
  const userId = req.authUser!.id;
  const owned = await prisma.$transaction(async tx => {
    // Share the same per-user lock as withdrawal creation and bank-account creation.
    await lockUser(tx, userId);
    const account = await tx.bankAccount.findFirst({ where: { id: req.params.id, userId } });
    if (!account) return null;
    if (!account.verifiedAt) throw Object.assign(new Error("Verify this bank account before making it the default payout account."), { statusCode: 409, errorCode: "BANK_NOT_VERIFIED" });
    await tx.bankAccount.updateMany({ where: { userId }, data: { isDefault: false } });
    return tx.bankAccount.update({ where: { id: account.id }, data: { isDefault: true } });
  });
  if (!owned) return failure(res, "Bank account not found.", 404, "BANK_ACCOUNT_NOT_FOUND");
  await prisma.$transaction(tx => notify(tx, { userId, category: "SECURITY", title: "Default bank account changed", message: `${owned.bankName} ending ${owned.accountNumberLast4} is now your default withdrawal account.` })).catch(error => console.error("Bank-default notification failed", error instanceof Error ? error.message : "unknown error"));
  await audit({ actorId: userId, action: "BANK_ACCOUNT_DEFAULT_CHANGED", entityType: "BankAccount", entityId: owned.id, ipAddress: req.ip });
  return success(res, null, "Default bank account updated.");
});

financialRouter.delete("/bank-accounts/:id", ...walletUserOnly, bankChangeLimiter, async (req, res) => {
  const userId = req.authUser!.id;
  const result = await prisma.$transaction(async tx => {
    // Serializing against withdrawal creation closes the check-then-delete race.
    await lockUser(tx, userId);
    const owned = await tx.bankAccount.findFirst({ where: { id: req.params.id, userId } });
    if (!owned) return { kind: "MISSING" as const };
    const active = await tx.withdrawal.count({ where: { bankAccountId: owned.id, status: { in: [...ACTIVE_WITHDRAWAL_STATUSES] } } });
    if (active) return { kind: "IN_USE" as const };
    await tx.bankAccount.delete({ where: { id: owned.id } });
    if (owned.isDefault) {
      const replacement = await tx.bankAccount.findFirst({ where: { userId, verifiedAt: { not: null } }, orderBy: { createdAt: "desc" } });
      if (replacement) await tx.bankAccount.update({ where: { id: replacement.id }, data: { isDefault: true } });
    }
    return { kind: "DELETED" as const, account: owned };
  });
  if (result.kind === "MISSING") return failure(res, "Bank account not found.", 404, "BANK_ACCOUNT_NOT_FOUND");
  if (result.kind === "IN_USE") return failure(res, "This account is attached to an active withdrawal and cannot be removed yet.", 409, "BANK_ACCOUNT_IN_USE");
  await prisma.$transaction(tx => notify(tx, { userId, category: "SECURITY", title: "Bank account removed", message: `${result.account.bankName} ending ${result.account.accountNumberLast4} was removed from your profile.` })).catch(error => console.error("Bank-removal notification failed", error instanceof Error ? error.message : "unknown error"));
  await audit({ actorId: userId, action: "BANK_ACCOUNT_REMOVED", entityType: "BankAccount", entityId: result.account.id, ipAddress: req.ip, details: { accountNumberLast4: result.account.accountNumberLast4 } });
  return success(res, null, "Bank account removed.");
});

// Admin may override a bank-name mismatch after reviewing evidence; every override is audited.
financialRouter.post("/admin/bank-accounts/:id/name-match-override", ...adminOnly, async (req, res) => {
  const body = z.object({ note: z.string().trim().min(10).max(500) }).parse(req.body);
  const bank = await prisma.bankAccount.findUnique({ where: { id: req.params.id } });
  if (!bank) return failure(res, "Bank account not found.", 404, "BANK_ACCOUNT_NOT_FOUND");
  const updated = await prisma.bankAccount.update({ where: { id: bank.id }, data: { nameMatchStatus: "ADMIN_OVERRIDE" } });
  await audit({ actorId: req.authUser!.id, action: "BANK_ACCOUNT_NAME_MATCH_OVERRIDE", entityType: "BankAccount", entityId: bank.id, ipAddress: req.ip, details: { note: body.note } });
  return success(res, cleanBank(updated), "Bank account name mismatch overridden.");
});

// ---------------- Earner: withdrawals ----------------
const withdrawalSchema = z.object({ amountKobo: z.number().int().positive().max(MAX_KOBO_AMOUNT), bankAccountId: z.string().min(1), currentPassword: z.string().max(200).optional() });

financialRouter.post("/withdrawals", ...walletUserOnly, requireUnrestricted, withdrawalLimiter, async (req, res) => {
  const body = withdrawalSchema.parse(req.body);
  const userId = req.authUser!.id;
  // Every withdrawal must be idempotent: retrying the same request returns the original row.
  const rawKey = req.get("Idempotency-Key")?.trim();
  if (!rawKey) return failure(res, "An Idempotency-Key header is required.", 400, "IDEMPOTENCY_KEY_REQUIRED");
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(rawKey)) return failure(res, "Idempotency-Key must be 8-100 letters, numbers, dashes or underscores.", 400, "INVALID_IDEMPOTENCY_KEY");
  const idempotencyKey = rawKey;
  const existing = await prisma.withdrawal.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey } } });
  if (existing) {
    if (existing.amountKobo !== body.amountKobo || existing.bankAccountId !== body.bankAccountId) return failure(res, "This idempotency key was already used for a different withdrawal.", 409, "IDEMPOTENCY_CONFLICT");
    return success(res, existing, "Withdrawal already submitted.", 200);
  }
  if (!body.currentPassword || !(await verifyUserCurrentPassword(userId, body.currentPassword))) return failure(res, "Your current password is not correct.", 403, "WRONG_PASSWORD");
  if (body.amountKobo < getSetting("MIN_WITHDRAWAL_KOBO")) return failure(res, `Minimum withdrawal is ${money(getSetting("MIN_WITHDRAWAL_KOBO"))}.`, 400, "BELOW_MINIMUM");

  try {
    const withdrawal = await prisma.$transaction(async tx => {
      await lockUser(tx, userId); // serialises this user's withdrawals: two simultaneous requests cannot both pass the balance check
      const bank = await tx.bankAccount.findFirst({ where: { id: body.bankAccountId, userId } });
      if (!bank) throw Object.assign(new Error("Choose a bank account saved to your profile."), { statusCode: 400 });
      const account = await tx.user.findUnique({ where: { id: userId }, select: { status: true, emailVerifiedAt: true, passwordChangedAt: true, firstName: true, lastName: true } });
      const nameMatches = bankNameMatchesUser(bank.accountName, account?.firstName ?? "", account?.lastName ?? "");
      if (bank.nameMatchStatus === "MISMATCH" || (bank.nameMatchStatus !== "ADMIN_OVERRIDE" && !nameMatches)) {
        if (bank.nameMatchStatus !== "MISMATCH") await tx.bankAccount.update({ where: { id: bank.id }, data: { nameMatchStatus: "MISMATCH" } });
        throw Object.assign(new Error("The name on this account must match your Boostora name."), { statusCode: 400, errorCode: "BANK_NAME_MISMATCH" });
      }
      const now = new Date();
      const bankCooldownHours = getSetting("BANK_ACCOUNT_COOLDOWN_HOURS");
      const bankReadyAt = new Date(bank.createdAt.getTime() + bankCooldownHours * 3_600_000);
      if (isWithinHold(bank.createdAt, bankCooldownHours, now)) throw Object.assign(new Error(`This bank account can receive withdrawals after ${bankReadyAt.toISOString()}.`), { statusCode: 400, errorCode: "BANK_ACCOUNT_COOLING_OFF" });
      const passwordHoldHours = getSetting("PASSWORD_CHANGE_WITHDRAWAL_HOLD_HOURS");
      const passwordReadyAt = account?.passwordChangedAt ? new Date(account.passwordChangedAt.getTime() + passwordHoldHours * 3_600_000) : null;
      if (isWithinHold(account?.passwordChangedAt, passwordHoldHours, now)) throw Object.assign(new Error(`Withdrawals are paused until ${passwordReadyAt!.toISOString()} after your password change.`), { statusCode: 400, errorCode: "PASSWORD_RECENTLY_CHANGED" });
      const advertiserHold = req.authUser!.accountType === AccountType.ADVERTISER ? await getAdvertiserWithdrawalHold(userId, tx) : null;
      const availableBalanceKobo = advertiserHold ? await getAdvertiserWithdrawableKobo(userId, tx, undefined, advertiserHold) : (await getFinancialPosition(userId, tx)).availableBalanceKobo;
      if (advertiserHold && body.amountKobo > advertiserHold.withdrawableKobo && advertiserHold.heldKobo > 0) {
        const release = advertiserHold.availableOn ? advertiserHold.availableOn.toLocaleString("en-NG") : "the hold period ends";
        throw Object.assign(new Error(`${money(advertiserHold.heldKobo)} of your balance came from recent deposits and can be withdrawn after ${release}.`), { statusCode: 400, errorCode: "FUNDS_ON_HOLD" });
      }
      const eligibility = checkWithdrawalEligibility({ amountKobo: body.amountKobo, minWithdrawalKobo: getSetting("MIN_WITHDRAWAL_KOBO"), availableBalanceKobo, accountActive: account?.status === "ACTIVE", accountRestricted: account?.status === "RESTRICTED", emailVerified: !!account?.emailVerifiedAt, bankAccountVerified: !!bank.verifiedAt });
      if (!eligibility.ok) {
        const messages: Record<typeof eligibility.reason, string> = {
          ACCOUNT_NOT_ACTIVE: "Your account must be active before requesting a withdrawal.", ACCOUNT_RESTRICTED: "Withdrawals are paused while your account is under review.", EMAIL_NOT_VERIFIED: "Verify your email before requesting a withdrawal.", BANK_NOT_VERIFIED: "Choose a bank account verified by Korapay.", BELOW_MINIMUM: `Minimum withdrawal is ${money(getSetting("MIN_WITHDRAWAL_KOBO"))}.`, INSUFFICIENT_BALANCE: "Insufficient available balance.", INVALID_AMOUNT: "Enter a valid withdrawal amount.",
        };
        throw Object.assign(new Error(messages[eligibility.reason]), { statusCode: eligibility.reason === "ACCOUNT_NOT_ACTIVE" || eligibility.reason === "ACCOUNT_RESTRICTED" || eligibility.reason === "EMAIL_NOT_VERIFIED" ? 403 : 400 });
      }
      // Advertiser requests are deliberately created as PENDING. The existing
      // admin-only APPROVE action is the required release gate before payout.
      const priorCount = await tx.withdrawal.count({ where: { userId } });
      const firstWithdrawalReview = getSetting("EARNER_FIRST_WITHDRAWAL_REVIEW") === 1 && priorCount === 0;
      const created = await tx.withdrawal.create({ data: { userId, bankAccountId: bank.id, amountKobo: body.amountKobo, feeKobo: 0, reference: makeReference("BOW"), idempotencyKey, status: WithdrawalStatus.PENDING, firstWithdrawalReview } });
      await notify(tx, { userId, category: "WITHDRAWAL", title: "Withdrawal requested", message: `Your withdrawal request ${created.reference} has been received. Funds are reserved while it is reviewed.` });
      return created;
    });
    // The withdrawal is already committed above. A failure to write the audit row must not turn a successful request into an error (the client would retry), so it is logged instead.
    await audit({ actorId: userId, action: "WITHDRAWAL_REQUESTED", entityType: "Withdrawal", entityId: withdrawal.id, ipAddress: req.ip, details: { amountKobo: withdrawal.amountKobo, reference: withdrawal.reference } })
      .catch(e => console.error("audit WITHDRAWAL_REQUESTED failed", e));
    return success(res, withdrawal, "Withdrawal request submitted for review. Funds are reserved while it is pending.", 201);
  } catch (error: any) {
    if (error?.code === "P2002" && idempotencyKey) {
      const existing = await prisma.withdrawal.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey } } });
      if (existing && existing.amountKobo === body.amountKobo && existing.bankAccountId === body.bankAccountId) return success(res, existing, "Withdrawal already submitted.", 200);
      if (existing) return failure(res, "This idempotency key was already used for a different withdrawal.", 409, "IDEMPOTENCY_CONFLICT");
    }
    throw error;
  }
});

financialRouter.get("/withdrawals", ...walletUserOnly, async (req, res) => {
  const items = await prisma.withdrawal.findMany({ where: { userId: req.authUser!.id }, include: { bankAccount: { select: { bankName: true, accountName: true, accountNumberLast4: true } } }, orderBy: { createdAt: "desc" } });
  return success(res, { items: items.map(withdrawalView) });
});

// ---------------- Admin: withdrawals ----------------
financialRouter.get("/admin/payouts/balance", ...adminOnly, async (_req, res) => {
  const provider = getPayoutProvider();
  if (!provider) return failure(res, "Korapay payouts are disabled.", 503, "PAYOUTS_DISABLED");
  return success(res, { currency: "NGN", availableBalanceKobo: await provider.getAvailableBalance("NGN") });
});

financialRouter.get("/admin/withdrawals", ...adminOnly, async (req, res) => {
  const status = z.nativeEnum(WithdrawalStatus).safeParse(req.query.status ?? "PENDING");
  if (!status.success) return failure(res, "Invalid withdrawal status.", 400, "INVALID_STATUS");
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  const where = { status: status.data, ...(q ? { OR: [
    { reference: { contains: q, mode: "insensitive" as const } },
    { user: { username: { contains: q, mode: "insensitive" as const } } },
    { user: { email: { contains: q, mode: "insensitive" as const } } },
    { bankAccount: { bankName: { contains: q, mode: "insensitive" as const } } },
    { bankAccount: { accountName: { contains: q, mode: "insensitive" as const } } },
  ] } : {}) };
  const items = await prisma.withdrawal.findMany({
    where,
    include: { user: { select: { id: true, username: true, email: true, accountType: true, status: true, passwordChangedAt: true, firstName: true, lastName: true } }, bankAccount: { select: { bankName: true, accountName: true, accountNumberLast4: true, verifiedAt: true, nameMatchStatus: true, createdAt: true } } },
    orderBy: { createdAt: "asc" }, take: 200,
  });
  const now = Date.now();
  const mismatchIds = items.filter(w => w.bankAccount.nameMatchStatus === "MISMATCH" || (w.bankAccount.nameMatchStatus !== "ADMIN_OVERRIDE" && !bankNameMatchesUser(w.bankAccount.accountName, w.user.firstName, w.user.lastName))).map(w => w.bankAccountId);
  if (mismatchIds.length) await prisma.bankAccount.updateMany({ where: { id: { in: mismatchIds }, nameMatchStatus: "MATCH" }, data: { nameMatchStatus: "MISMATCH" } });
  const itemsWithRisk = items.map(w => ({ ...w, riskBadges: {
    firstWithdrawal: w.firstWithdrawalReview,
    bankNameMismatch: w.bankAccount.nameMatchStatus === "MISMATCH" || (w.bankAccount.nameMatchStatus !== "ADMIN_OVERRIDE" && !bankNameMatchesUser(w.bankAccount.accountName, w.user.firstName, w.user.lastName)),
    newBankAccountHoursOld: Math.max(0, Math.floor((now - w.bankAccount.createdAt.getTime()) / 3_600_000)),
    isBankAccountCoolingOff: w.bankAccount.createdAt.getTime() + getSetting("BANK_ACCOUNT_COOLDOWN_HOURS") * 3_600_000 > now,
    passwordChangedRecently: !!w.user.passwordChangedAt && w.user.passwordChangedAt.getTime() + getSetting("PASSWORD_CHANGE_WITHDRAWAL_HOLD_HOURS") * 3_600_000 > now,
  } }));
  return success(res, { items: itemsWithRisk });
});

// Admins need the full number to make a manual transfer. Every view is written to the audit log.
financialRouter.get("/admin/withdrawals/:id/bank-details", ...adminOnly, async (req, res) => {
  const w = await prisma.withdrawal.findUnique({ where: { id: req.params.id }, include: { bankAccount: true } });
  if (!w) return failure(res, "Withdrawal not found.", 404, "WITHDRAWAL_NOT_FOUND");
  await audit({ actorId: req.authUser!.id, action: "WITHDRAWAL_BANK_DETAILS_VIEWED", entityType: "Withdrawal", entityId: w.id, ipAddress: req.ip });
  return success(res, { bankName: w.bankAccount.bankName, bankCode: w.bankAccount.bankCode, accountName: w.bankAccount.accountName, accountNumber: decryptAccountNumber(w.bankAccount.accountNumberEnc), amountKobo: w.amountKobo, reference: w.reference });
});

const ACTION_TARGET = { APPROVE: "APPROVED", REJECT: "REJECTED", LEGACY_MARK_PAID: "PAID", LEGACY_MARK_FAILED: "FAILED" } as const;
const ALLOWED_TRANSITIONS: Record<string, string[]> = { PENDING: ["APPROVED", "REJECTED"], APPROVED: ["REJECTED"], PROCESSING: ["PAID", "FAILED"] };

financialRouter.patch("/admin/withdrawals/:id", ...adminOnly, requireAdminPassword, async (req, res) => {
  const body = z.object({ action: z.enum(["APPROVE", "REJECT", "LEGACY_MARK_PAID", "LEGACY_MARK_FAILED"]), adminNote: z.string().trim().max(500).optional() }).parse(req.body);
  const item = await prisma.withdrawal.findUnique({ where: { id: req.params.id } });
  if (!item) return failure(res, "Withdrawal not found.", 404, "WITHDRAWAL_NOT_FOUND");
  const next = ACTION_TARGET[body.action];
  if (!(ALLOWED_TRANSITIONS[item.status] || []).includes(next)) return failure(res, `Cannot move withdrawal from ${item.status} to ${next}.`, 409, "INVALID_TRANSITION");
  const legacyAction = body.action.startsWith("LEGACY_");
  if (legacyAction && item.payoutState !== "LEGACY_MANUAL") return failure(res, "Manual settlement is only available for withdrawals created before Korapay automation.", 409, "NOT_LEGACY_WITHDRAWAL");
  if (next === "FAILED" && !body.adminNote) return failure(res, "A note explaining the failure is required.", 422, "NOTE_REQUIRED");
  if (next === "REJECTED" && !body.adminNote) return failure(res, "A note explaining the decision is required.", 422, "NOTE_REQUIRED");
  if (next === "APPROVED" && item.firstWithdrawalReview && (body.adminNote ?? "").trim().length < 5) return failure(res, "Add a short review note before approving this first withdrawal.", 422, "FIRST_WITHDRAWAL_NOTE_REQUIRED");
  const result = await prisma.$transaction(async tx => {
    await lockUser(tx, item.userId);
    if (next === "APPROVED") {
      const owner = await tx.user.findUnique({ where: { id: item.userId }, select: { status: true } });
      if (!owner || owner.status !== "ACTIVE") throw Object.assign(new Error("This account is not active. Reject the withdrawal or restore the account before approving it."), { statusCode: 409, errorCode: "ACCOUNT_NOT_ACTIVE" });
    }
    const claimed = await tx.withdrawal.updateMany({ where: { id: item.id, status: item.status }, data: { status: next, adminNote: body.adminNote ?? item.adminNote, reviewedById: req.authUser!.id, ...(next === "APPROVED" ? { approvedById: req.authUser!.id } : {}), reviewedAt: new Date(), payoutState: legacyAction ? (next === "PAID" ? "SUCCEEDED_MANUAL" : "FAILED_MANUAL") : next === "REJECTED" ? "REJECTED" : item.payoutState } });
    if (claimed.count !== 1) throw Object.assign(new Error("This withdrawal was just updated by someone else. Refresh and try again."), { statusCode: 409 });
    if (next === "PAID") {
      await tx.walletTransaction.create({ data: { userId: item.userId, type: "WITHDRAWAL", status: "COMPLETED", amountKobo: item.amountKobo + item.feeKobo, reference: `${item.reference}_DEBIT`, description: "Legacy manually confirmed withdrawal", relatedEntityId: item.id } });
    }
    await notify(tx, { userId: item.userId, category: "WITHDRAWAL", title: `Withdrawal ${next.toLowerCase()}`, message: body.adminNote || (next === "APPROVED" ? `Your withdrawal ${item.reference} was approved and is queued for payout.` : next === "PAID" ? `Your legacy withdrawal ${item.reference} was manually confirmed as paid.` : `Your withdrawal ${item.reference} was rejected or failed. The reserved amount is available in your wallet again.`) });
    return tx.withdrawal.findUnique({ where: { id: item.id } });
  });
  await audit({ actorId: req.authUser!.id, action: `WITHDRAWAL_${body.action}`, entityType: "Withdrawal", entityId: item.id, ipAddress: req.ip, details: { from: item.status, to: next } });
  return success(res, result, `Withdrawal ${next.toLowerCase()}.`);
});

financialRouter.post("/admin/withdrawals/:id/payout", ...adminOnly, requireAdminPassword, async (req, res) => {
  const result = await initiateKorapayPayout(req.params.id, req.authUser!.id, req.ip);
  const payout = await prisma.withdrawal.findUnique({ where: { id: req.params.id }, select: { amountKobo: true, reference: true, user: { select: { username: true } } } });
  if (payout && payout.amountKobo >= getSetting("ADMIN_DUAL_APPROVAL_THRESHOLD_KOBO")) {
    await prisma.$transaction(tx => notifyActiveAdmins(tx, { title: "Large payout initiated", message: `A Korapay payout for ${money(payout.amountKobo)} to @${payout.user.username} was initiated. Reference: ${payout.reference}.` })).catch(error => console.error("Large payout alert failed", error instanceof Error ? error.message : "unknown error"));
  }
  return success(res, result, result.outcomeUnknown ? "Payout outcome is unknown. Funds remain reserved; reconcile before taking any further action." : result.status === "PAID" ? "Payout verified and marked paid." : "Payout submitted to Korapay and is processing.");
});

financialRouter.post("/admin/withdrawals/:id/reconcile", ...adminOnly, async (req, res) => {
  const result = await reconcileKorapayPayout(req.params.id, req.authUser!.id, req.ip);
  return success(res, result, result.status === "PAID" ? "Payout independently verified as successful." : result.status === "FAILED" ? "Payout independently verified as failed; reserved funds released." : "Payout is still pending. Funds remain reserved.");
});

financialRouter.post("/admin/withdrawals/:id/mark-not-sent", ...adminOnly, requireAdminPassword, async (req, res) => {
  const body = z.object({ note: z.string().trim().min(10).max(500) }).parse(req.body);
  const result = await markKorapayPayoutNotSent(req.params.id, req.authUser!.id, body.note, req.ip);
  return success(res, result, "Withdrawal marked as not sent after fresh Korapay verification; reserved funds released.");
});

// ---------------- Admin: two-person manual deposit control ----------------
const depositSchema = z.object({ userId: z.string().min(1), amountKobo: z.number().int().positive().max(MAX_KOBO_AMOUNT), externalReference: z.string().trim().min(3).max(100), note: z.string().trim().min(5).max(500) });

// First admin records a request only. No wallet credit is created at this stage.
financialRouter.post("/admin/manual-deposits", ...adminOnly, requireAdminPassword, async (req, res) => {
  const body = depositSchema.parse(req.body);
  if (body.amountKobo > getSetting("MANUAL_DEPOSIT_MAX_KOBO")) return failure(res, `A manual deposit cannot exceed ${money(getSetting("MANUAL_DEPOSIT_MAX_KOBO"))}.`, 422, "MANUAL_DEPOSIT_LIMIT");
  const user = await prisma.user.findUnique({ where: { id: body.userId }, select: { id: true, username: true, accountType: true } });
  if (!user || user.accountType !== "ADVERTISER") return failure(res, "Deposit target must be an existing advertiser.", 400, "INVALID_DEPOSIT_TARGET");
  const externalReference = body.externalReference.trim();
  try {
    const request = await prisma.$transaction(async tx => {
      const created = await tx.manualDepositRequest.create({ data: { advertiserId: user.id, amountKobo: body.amountKobo, externalReference, note: body.note, requestedById: req.authUser!.id } });
      await notifyActiveAdmins(tx, { title: "Manual deposit needs approval", message: `A manual deposit request for @${user.username} (${money(body.amountKobo)}) needs review. Reference: ${externalReference}.`, excludeUserId: req.authUser!.id });
      return created;
    });
    await audit({ actorId: req.authUser!.id, action: "MANUAL_DEPOSIT_REQUESTED", entityType: "ManualDepositRequest", entityId: request.id, ipAddress: req.ip, details: { advertiserId: user.id, amountKobo: body.amountKobo, externalReference } }).catch(error => console.error("MANUAL_DEPOSIT_REQUESTED audit failed", error instanceof Error ? error.message : "unknown error"));
    return success(res, request, "Manual deposit request submitted. A different administrator must approve it before any wallet credit is made.", 201);
  } catch (error: any) {
    if (error?.code === "P2002") return failure(res, "This external reference has already been used.", 409, "DUPLICATE_DEPOSIT_REFERENCE");
    throw error;
  }
});

financialRouter.get("/admin/manual-deposits", ...adminOnly, async (_req, res) => {
  const items = await prisma.manualDepositRequest.findMany({ where: { status: "PENDING" }, orderBy: { requestedAt: "asc" }, include: { advertiser: { select: { id: true, username: true, email: true } }, requestedBy: { select: { id: true, username: true } } } });
  return success(res, { items });
});

financialRouter.post("/admin/manual-deposits/:id/decision", ...adminOnly, requireAdminPassword, async (req, res) => {
  const body = z.object({ decision: z.enum(["APPROVE", "REJECT"]), note: z.string().trim().min(5).max(500) }).parse(req.body);
  const request = await prisma.manualDepositRequest.findUnique({ where: { id: req.params.id } });
  if (!request) return failure(res, "Manual deposit request not found.", 404, "MANUAL_DEPOSIT_NOT_FOUND");
  if (!canDecideManualDeposit(request.requestedById, req.authUser!.id)) return failure(res, "A different administrator must decide this request.", 403, "SAME_ADMIN_NOT_ALLOWED");
  if (request.status !== "PENDING") return failure(res, "This manual deposit request has already been decided.", 409, "REQUEST_ALREADY_DECIDED");
  const result = await prisma.$transaction(async tx => {
    await lockUser(tx, request.advertiserId);
    const claimed = await tx.manualDepositRequest.updateMany({ where: { id: request.id, status: "PENDING", requestedById: { not: req.authUser!.id } }, data: { status: body.decision === "APPROVE" ? "APPROVED" : "REJECTED", decidedById: req.authUser!.id, decidedAt: new Date(), note: `${request.note}\nDecision: ${body.note}` } });
    if (claimed.count !== 1) throw Object.assign(new Error("This request was already decided. Refresh and try again."), { statusCode: 409 });
    let ledger = null;
    if (body.decision === "APPROVE") {
      ledger = await tx.walletTransaction.create({ data: { userId: request.advertiserId, type: "DEPOSIT", status: "COMPLETED", amountKobo: request.amountKobo, reference: `MANUAL_DEP_${request.externalReference}`, description: "Second-admin-approved manual advertiser wallet deposit", metadata: { externalReference: request.externalReference, requestId: request.id, requestedById: request.requestedById, approvedById: req.authUser!.id } } });
      await tx.manualDepositRequest.update({ where: { id: request.id }, data: { walletTransactionId: ledger.id } });
      await notify(tx, { userId: request.advertiserId, category: "WALLET", title: "Wallet funded", message: `A manual deposit of ${money(request.amountKobo)} was approved and added to your wallet. Reference: ${request.externalReference}.` });
    } else {
      await notify(tx, { userId: request.advertiserId, category: "WALLET", title: "Manual deposit not approved", message: `Your manual deposit request was not approved. Note: ${body.note}` });
    }
    return { request: await tx.manualDepositRequest.findUnique({ where: { id: request.id } }), ledger };
  });
  await audit({ actorId: req.authUser!.id, action: body.decision === "APPROVE" ? "MANUAL_DEPOSIT_APPROVED" : "MANUAL_DEPOSIT_REJECTED", entityType: "ManualDepositRequest", entityId: request.id, ipAddress: req.ip, details: { amountKobo: request.amountKobo, note: body.note, walletTransactionId: result.ledger?.id } }).catch(error => console.error("Manual deposit decision audit failed", error instanceof Error ? error.message : "unknown error"));
  return success(res, result, body.decision === "APPROVE" ? "Manual deposit approved and credited." : "Manual deposit request rejected.");
});

financialRouter.get("/admin/financial-summary", ...adminOnly, async (_req, res) => {
  const [deposits, withdrawals, rewards, campaignDebits] = await Promise.all([
    prisma.walletTransaction.aggregate({ where: { type: "DEPOSIT", status: "COMPLETED" }, _sum: { amountKobo: true }, _count: { id: true } }),
    prisma.withdrawal.aggregate({ where: { status: { in: [...ACTIVE_WITHDRAWAL_STATUSES] } }, _sum: { amountKobo: true, feeKobo: true }, _count: { id: true } }),
    prisma.walletTransaction.aggregate({ where: { type: { in: ["TASK_REWARD", "REFERRAL_REWARD"] }, status: "COMPLETED" }, _sum: { amountKobo: true } }),
    prisma.walletTransaction.aggregate({ where: { type: "CAMPAIGN_DEBIT", status: "COMPLETED" }, _sum: { amountKobo: true } }),
  ]);
  return success(res, {
    currency: "NGN",
    confirmedDepositsKobo: deposits._sum.amountKobo || 0, confirmedDepositCount: deposits._count.id,
    activeWithdrawalReserveKobo: (withdrawals._sum.amountKobo || 0) + (withdrawals._sum.feeKobo || 0), activeWithdrawalCount: withdrawals._count.id,
    earnerRewardsKobo: rewards._sum.amountKobo || 0, campaignDebitsKobo: campaignDebits._sum.amountKobo || 0,
  });
});

// ---------------- Advertiser: Korapay deposits ----------------
const createDepositSchema = z.object({ amountKobo: z.number().int().positive().max(MAX_KOBO_AMOUNT) });
financialRouter.post("/deposits", authenticate, requireRole(AccountType.ADVERTISER), requireUnrestricted, async (req, res) => {
  const body = createDepositSchema.parse(req.body);
  if (env.PAYMENT_PROVIDER !== "korapay") return failure(res, "Online deposits are temporarily unavailable. Please contact payments support.", 503, "PAYMENTS_DISABLED");
  if (env.KORAPAY_MODE === "live" && !env.KORAPAY_LIVE_ENABLED) return failure(res, "Korapay live payments have not been explicitly activated.", 503, "LIVE_PAYMENTS_DISABLED");
  if (body.amountKobo < env.KORAPAY_MIN_DEPOSIT_KOBO || body.amountKobo > env.KORAPAY_MAX_DEPOSIT_KOBO || body.amountKobo % 100 !== 0) return failure(res, "Enter an amount within the allowed limits in whole naira.", 400, "INVALID_DEPOSIT_AMOUNT");
  const idempotencyKey = String(req.header("Idempotency-Key") || "").trim();
  if (!idempotencyKey || idempotencyKey.length < 12 || idempotencyKey.length > 128) return failure(res, "A valid Idempotency-Key header is required.", 400, "IDEMPOTENCY_KEY_REQUIRED");
  const user = await prisma.user.findUnique({ where: { id: req.authUser!.id }, select: { id: true, username: true, email: true, firstName: true, lastName: true, accountType: true } });
  if (!user || user.accountType !== "ADVERTISER") return failure(res, "Advertiser account not found.", 403, "ADVERTISER_REQUIRED");
  const existing = await prisma.depositIntent.findUnique({ where: { idempotencyKey } });
  if (existing) {
    if (existing.userId !== user.id || existing.expectedAmountKobo !== body.amountKobo) return failure(res, "This idempotency key was already used for a different request.", 409, "IDEMPOTENCY_CONFLICT");
    if (existing.checkoutUrl && existing.status !== "FAILED") return success(res, { id: existing.id, reference: existing.reference, checkoutUrl: existing.checkoutUrl, status: existing.status, amountKobo: existing.expectedAmountKobo }, "Existing deposit checkout returned.");
    return failure(res, "This deposit attempt cannot be reused. Start a new deposit with a new idempotency key.", 409, "DEPOSIT_ATTEMPT_CLOSED");
  }
  const reference = makeReference("BKP");
  const intent = await prisma.depositIntent.create({ data: { userId: user.id, reference, idempotencyKey, expectedAmountKobo: body.amountKobo, expiresAt: new Date(Date.now() + env.KORAPAY_CHECKOUT_TTL_MINUTES * 60_000) } });
  if (body.amountKobo >= getSetting("ADMIN_DUAL_APPROVAL_THRESHOLD_KOBO")) {
    await prisma.$transaction(tx => notifyActiveAdmins(tx, { title: "Large advertiser deposit initiated", message: `Advertiser @${user.username} created a Korapay deposit checkout for ${money(body.amountKobo)}. Reference: ${reference}. This is a checkout alert, not proof of payment.` })).catch(error => console.error("Large deposit alert failed", error instanceof Error ? error.message : "unknown error"));
  }
  try {
    const provider = getPaymentProvider();
    if (!provider) throw new Error("Korapay payment provider is not configured.");
    const checkout = await provider.initializeCheckout({ reference, amountKobo: body.amountKobo, currency: "NGN", customerEmail: user.email, callbackUrl: `${env.FRONTEND_ORIGIN}/advertiser/wallet?deposit=return`, metadata: { userId: user.id, notificationUrl: `${env.API_URL}/api/webhooks/korapay` } });
    const updated = await prisma.depositIntent.update({ where: { id: intent.id }, data: { status: "PENDING", checkoutUrl: checkout.checkoutUrl, providerReference: checkout.providerReference } });
    await audit({ actorId: user.id, action: "KORAPAY_DEPOSIT_INITIALIZED", entityType: "DepositIntent", entityId: intent.id, ipAddress: req.ip, details: { amountKobo: body.amountKobo, reference } });
    return success(res, { id: updated.id, reference: updated.reference, checkoutUrl: updated.checkoutUrl, status: updated.status, amountKobo: updated.expectedAmountKobo, expiresAt: updated.expiresAt }, "Continue to Korapay to complete your payment.", 201);
  } catch (error) {
    const statusCode = Number((error as { statusCode?: number })?.statusCode ?? 0);
    // A timeout/5xx can mean Korapay accepted the charge but its response was lost. Keep it reconcilable.
    const definitiveRejection = statusCode >= 400 && statusCode < 500;
    await prisma.depositIntent.update({ where: { id: intent.id }, data: { status: definitiveRejection ? "FAILED" : "INITIALIZING", failureReason: error instanceof Error ? error.message.slice(0, 300) : "Checkout initialization outcome is unknown; reconciliation required." } });
    throw error;
  }
});

financialRouter.get("/deposits", authenticate, requireRole(AccountType.ADVERTISER), async (req, res) => {
  const rows = await prisma.depositIntent.findMany({ where: { userId: req.authUser!.id }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true, reference: true, expectedAmountKobo: true, currency: true, status: true, failureReason: true, createdAt: true, completedAt: true } });
  return success(res, { items: rows });
});

financialRouter.get("/admin/deposits", ...adminOnly, async (req, res) => {
  const status = typeof req.query.status === "string" && ["INITIALIZING", "PENDING", "COMPLETED", "FAILED", "EXPIRED", "AMOUNT_MISMATCH"].includes(req.query.status) ? req.query.status as any : undefined;
  const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  const where = { ...(status ? { status } : {}), ...(q ? { OR: [{ reference: { contains: q, mode: "insensitive" as const } }, { user: { email: { contains: q, mode: "insensitive" as const } } }, { user: { username: { contains: q, mode: "insensitive" as const } } }] } : {}) };
  const [items, total, events] = await Promise.all([
    prisma.depositIntent.findMany({ where, include: { user: { select: { id: true, username: true, email: true } } }, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.depositIntent.count({ where }),
    prisma.providerEvent.findMany({ where: { provider: "korapay" }, orderBy: { receivedAt: "desc" }, take: 50 }),
  ]);
  return success(res, { items, total, recentProviderEvents: events });
});

financialRouter.post("/admin/deposits/:id/reconcile", ...adminOnly, async (req, res) => {
  const result = await reconcileKorapayDeposit(req.params.id, req.authUser!.id, req.ip);
  return success(res, result, result.reconciled ? "Provider verification completed." : "Deposit has not been verified as paid.");
});

financialRouter.post("/admin/deposits/:id/resolve-mismatch", ...adminOnly, requireAdminPassword, async (req, res) => {
  const body = z.object({ action: z.enum(["CREDIT_VERIFIED_AMOUNT", "MARK_REFUND_AT_PROVIDER"]), note: z.string().trim().min(10).max(500) }).parse(req.body);
  const result = await resolveKorapayDepositMismatch(req.params.id, req.authUser!.id, body.action, body.note, req.ip);
  return success(res, result, body.action === "CREDIT_VERIFIED_AMOUNT" ? "Freshly verified provider amount credited without commission." : "Deposit marked for refund in the Korapay dashboard.");
});
