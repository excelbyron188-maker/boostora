import { createHash } from "crypto";
import { recordInvalidWebhookSignature } from "../lib/webhook-abuse";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { getPayoutProvider } from "../integrations/registry";
import { decryptAccountNumber } from "./bank-crypto";
import { notify, notifyActiveAdmins } from "./notifications";
import { audit } from "./audit";
import { checkHighValuePayoutApproval, checkPayoutMatches, payoutSubmissionOutcome } from "../lib/payout-rules";
import { getSetting } from "./settings";
import { lockUser } from "./financial";

const PROVIDER = "korapay";
const money = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG")}`;

async function settleVerifiedPayout(withdrawalId: string, verified: { reference: string; amountKobo: number; feeKobo?: number; currency: string; paid: boolean; failed: boolean }, actorId?: string, ipAddress?: string) {
  const result = await prisma.$transaction(async tx => {
    const owner = await tx.withdrawal.findUnique({ where: { id: withdrawalId }, select: { userId: true } });
    if (!owner) throw Object.assign(new Error("Withdrawal not found."), { statusCode: 404 });
    // Lock order is always User first, then Withdrawal, matching payout claims and account-status changes.
    await lockUser(tx, owner.userId);
    await tx.$queryRaw`SELECT id FROM "Withdrawal" WHERE id = ${withdrawalId} FOR UPDATE`;
    const current = await tx.withdrawal.findUnique({ where: { id: withdrawalId } });
    if (!current) throw Object.assign(new Error("Withdrawal not found."), { statusCode: 404 });
    // A late, independently verified PAID response must override a prior FAILED/REJECTED
    // decision. A verified failure must never overwrite an already terminal decision.
    if (current.status === "PAID") return { changed: false, status: current.status };
    const itemForSettlement = current;
    const match = checkPayoutMatches({ reference: itemForSettlement.reference, amountKobo: itemForSettlement.amountKobo, currency: "NGN" }, verified);
    if (!match.ok) {
      await tx.withdrawal.update({ where: { id: itemForSettlement.id }, data: { payoutState: "MISMATCH", payoutLastCheckedAt: new Date(), payoutFailureReason: "Korapay verification did not match the withdrawal reference, amount or currency." } });
      return { changed: false, mismatch: true, status: itemForSettlement.status };
    }
    if (verified.paid) {
      const ledgerReference = `${itemForSettlement.reference}_DEBIT`;
      const prior = await tx.walletTransaction.findUnique({ where: { reference: ledgerReference } });
      if (!prior) await tx.walletTransaction.create({ data: { userId: itemForSettlement.userId, type: "WITHDRAWAL", status: "COMPLETED", amountKobo: itemForSettlement.amountKobo + itemForSettlement.feeKobo, reference: ledgerReference, description: "Korapay-confirmed wallet withdrawal", relatedEntityId: itemForSettlement.id, metadata: { provider: PROVIDER, providerReference: verified.reference } } });
      await tx.withdrawal.update({ where: { id: itemForSettlement.id }, data: { status: "PAID", payoutState: "SUCCEEDED", payoutProviderFeeKobo: verified.feeKobo ?? itemForSettlement.payoutProviderFeeKobo, payoutVerifiedAt: new Date(), payoutLastCheckedAt: new Date(), payoutFailureReason: null } });
      const lateAfterRelease = itemForSettlement.status === "FAILED" || itemForSettlement.status === "REJECTED";
      await notify(tx, { userId: itemForSettlement.userId, category: "WITHDRAWAL", title: lateAfterRelease ? "Withdrawal paid after prior release" : "Withdrawal paid", message: `${money(itemForSettlement.amountKobo)} has been confirmed as paid to your bank account. Reference: ${itemForSettlement.reference}${lateAfterRelease ? ". This payout was previously marked failed/rejected, so the wallet balance is being reconciled." : ""}` });
      if (lateAfterRelease) {
        await tx.fraudFlag.upsert({
          where: { dedupeKey: `LATE_PAYOUT_AFTER_RELEASE_${itemForSettlement.id}` },
          create: { userId: itemForSettlement.userId, type: "LATE_PAYOUT_AFTER_RELEASE", severity: "HIGH", summary: "Korapay later confirmed a payout as paid after its reservation had been released.", evidence: { withdrawalId: itemForSettlement.id, reference: itemForSettlement.reference, amountKobo: itemForSettlement.amountKobo + itemForSettlement.feeKobo }, dedupeKey: `LATE_PAYOUT_AFTER_RELEASE_${itemForSettlement.id}` },
          update: {},
        });
        try { await notifyActiveAdmins(tx, { title: "URGENT: Late Korapay payout success", message: `Withdrawal ${itemForSettlement.reference} for user ${itemForSettlement.userId} was verified PAID after funds had been released. Review wallet balance and account activity.` }); }
        catch (error) { console.error("Late payout admin alert failed", error instanceof Error ? error.message : "unknown error"); }
      }
      return { changed: true, status: "PAID", lateAfterRelease };
    }
    if (verified.failed) {
      if (current.status === "FAILED" || current.status === "REJECTED") return { changed: false, status: current.status };
      await tx.withdrawal.update({ where: { id: itemForSettlement.id }, data: { status: "FAILED", payoutState: "FAILED", payoutProviderFeeKobo: verified.feeKobo ?? itemForSettlement.payoutProviderFeeKobo, payoutLastCheckedAt: new Date(), payoutVerifiedAt: new Date(), payoutFailureReason: "Korapay confirmed that the transfer failed.", adminNote: itemForSettlement.adminNote ?? "Korapay confirmed that the transfer failed." } });
      await notify(tx, { userId: itemForSettlement.userId, category: "WITHDRAWAL", title: "Withdrawal failed", message: `Your withdrawal ${itemForSettlement.reference} failed. The reserved amount is available in your Boostora wallet again.` });
      return { changed: true, status: "FAILED" };
    }
    await tx.withdrawal.update({ where: { id: itemForSettlement.id }, data: { payoutState: "ACCEPTED", payoutProviderFeeKobo: verified.feeKobo ?? itemForSettlement.payoutProviderFeeKobo, payoutLastCheckedAt: new Date(), payoutFailureReason: null } });
    return { changed: false, pending: true, status: itemForSettlement.status };
  });
  const lateAfterRelease = "lateAfterRelease" in result && result.lateAfterRelease === true;
  if (result.changed) await audit({ actorId, action: lateAfterRelease ? "KORAPAY_PAYOUT_LATE_SUCCESS" : result.status === "PAID" ? "KORAPAY_PAYOUT_PAID" : "KORAPAY_PAYOUT_FAILED", entityType: "Withdrawal", entityId: withdrawalId, ipAddress, details: { provider: PROVIDER, status: result.status, lateAfterRelease } }).catch(error => console.error("Payout settlement audit failed", error instanceof Error ? error.message : "unknown error"));
  return result;
}

export async function initiateKorapayPayout(withdrawalId: string, actorId: string, ipAddress?: string) {
  const provider = getPayoutProvider();
  if (!provider) throw Object.assign(new Error("Korapay payouts are not enabled. Configure PAYOUT_PROVIDER=korapay and the server-side keys."), { statusCode: 503 });

  const requested = await prisma.withdrawal.findUnique({ where: { id: withdrawalId }, select: { amountKobo: true, status: true, payoutState: true, approvedById: true } });
  if (!requested) throw Object.assign(new Error("Withdrawal not found."), { statusCode: 404 });
  if (requested.status !== "APPROVED" || requested.payoutState !== "NOT_SUBMITTED") throw Object.assign(new Error("Only an approved withdrawal that has never been submitted can be paid out."), { statusCode: 409 });
  const preflightApproval = checkHighValuePayoutApproval({ amountKobo: requested.amountKobo, thresholdKobo: getSetting("ADMIN_DUAL_APPROVAL_THRESHOLD_KOBO"), actorId, approvedById: requested.approvedById });
  if (!preflightApproval.ok) throw Object.assign(
    new Error(preflightApproval.reason === "SAME_ADMIN_NOT_ALLOWED"
      ? "A different administrator must initiate this high-value payout than the administrator who approved it."
      : "This high-value withdrawal has no recorded independent administrator approval. Re-approve it before payout."),
    { statusCode: preflightApproval.reason === "SAME_ADMIN_NOT_ALLOWED" ? 403 : 409, errorCode: preflightApproval.reason },
  );
  // Liquidity is informational only; the locked claim below rechecks all mutable state.
  const availableBalanceKobo = await provider.getAvailableBalance("NGN");
  if (availableBalanceKobo < requested.amountKobo) throw Object.assign(new Error("Korapay merchant balance is insufficient. Fund the merchant balance before initiating this payout."), { statusCode: 409 });

  // Step A: claim exactly once. Account status is rechecked inside the same transaction
  // that moves APPROVED -> PROCESSING, preventing payouts to suspended accounts.
  const claimed = await prisma.$transaction(async tx => {
    const owner = await tx.withdrawal.findUnique({ where: { id: withdrawalId }, select: { userId: true } });
    if (!owner) throw Object.assign(new Error("Withdrawal not found."), { statusCode: 404 });
    await lockUser(tx, owner.userId);
    await tx.$queryRaw`SELECT id FROM "Withdrawal" WHERE id = ${withdrawalId} FOR UPDATE`;
    const item = await tx.withdrawal.findUnique({ where: { id: withdrawalId }, include: { user: true, bankAccount: true } });
    if (!item) throw Object.assign(new Error("Withdrawal not found."), { statusCode: 404 });
    if (item.status !== "APPROVED" || item.payoutState !== "NOT_SUBMITTED") throw Object.assign(new Error("Only an approved withdrawal that has never been submitted can be paid out."), { statusCode: 409 });
    const independentApproval = checkHighValuePayoutApproval({
      amountKobo: item.amountKobo,
      thresholdKobo: getSetting("ADMIN_DUAL_APPROVAL_THRESHOLD_KOBO"),
      actorId,
      approvedById: item.approvedById,
    });
    if (!independentApproval.ok) throw Object.assign(
      new Error(independentApproval.reason === "SAME_ADMIN_NOT_ALLOWED"
        ? "A different administrator must initiate this high-value payout than the administrator who approved it."
        : "This high-value withdrawal has no recorded independent administrator approval. Re-approve it before payout."),
      { statusCode: independentApproval.reason === "SAME_ADMIN_NOT_ALLOWED" ? 403 : 409, errorCode: independentApproval.reason },
    );
    if (item.user.status !== "ACTIVE") throw Object.assign(new Error("The account is not active. Reject the withdrawal or restore the account before payout."), { statusCode: 409, errorCode: "ACCOUNT_NOT_ACTIVE" });
    if (!item.bankAccount.verifiedAt) throw Object.assign(new Error("The destination bank account is not verified."), { statusCode: 409 });
    await tx.withdrawal.update({ where: { id: item.id }, data: { status: "PROCESSING", payoutProvider: PROVIDER, payoutState: "SUBMITTING", payoutSubmittedAt: new Date(), payoutAttemptCount: { increment: 1 }, payoutFailureReason: null, payoutInitiatedById: actorId } });
    return { item };
  });

  const payoutRequest = {
    reference: claimed.item.reference, amountKobo: claimed.item.amountKobo, currency: "NGN" as const,
    bankCode: claimed.item.bankAccount.bankCode, bankName: claimed.item.bankAccount.bankName,
    accountNumber: decryptAccountNumber(claimed.item.bankAccount.accountNumberEnc), accountName: claimed.item.bankAccount.accountName,
    customerName: `${claimed.item.user.firstName} ${claimed.item.user.lastName}`.trim(), customerEmail: claimed.item.user.email,
    notificationUrl: `${env.API_URL.replace(/\/+$/, "")}/api/webhooks/korapay`,
  };

  // Step B: only errors thrown by createPayout are eligible for submission-outcome
  // classification. A timeout/network/ambiguous result keeps the reservation in place.
  let submitted: Awaited<ReturnType<typeof provider.createPayout>>;
  try {
    submitted = await provider.createPayout(payoutRequest);
  } catch (error) {
    const statusCode = Number((error as { statusCode?: number })?.statusCode ?? 0);
    const definitive = payoutSubmissionOutcome(statusCode) === "DEFINITIVE_FAILURE";
    if (definitive) {
      await prisma.$transaction(async tx => {
        const owner = await tx.withdrawal.findUnique({ where: { id: withdrawalId }, select: { userId: true } });
        if (!owner) return;
        await lockUser(tx, owner.userId);
        await tx.$queryRaw`SELECT id FROM "Withdrawal" WHERE id = ${withdrawalId} FOR UPDATE`;
        const item = await tx.withdrawal.findUnique({ where: { id: withdrawalId } });
        if (!item || item.status !== "PROCESSING" || item.payoutState !== "SUBMITTING") return;
        await tx.withdrawal.update({ where: { id: item.id }, data: { status: "FAILED", payoutState: "FAILED", payoutFailureReason: error instanceof Error ? error.message.slice(0, 500) : "Korapay definitively rejected payout submission." } });
        await notify(tx, { userId: item.userId, category: "WITHDRAWAL", title: "Withdrawal could not be submitted", message: `Your withdrawal ${item.reference} was rejected by Korapay before acceptance. The reserved amount is available in your wallet again.` });
      });
      await audit({ actorId, action: "KORAPAY_PAYOUT_REJECTED_BY_PROVIDER", entityType: "Withdrawal", entityId: withdrawalId, ipAddress, details: { statusCode, outcome: "DEFINITIVE_FAILURE" } }).catch(() => undefined);
      throw error;
    }
    await prisma.withdrawal.update({ where: { id: withdrawalId }, data: { payoutState: "UNKNOWN", payoutFailureReason: error instanceof Error ? error.message.slice(0, 500) : "Payout submission outcome is unknown. Verify before taking further action." } }).catch(() => undefined);
    await audit({ actorId, action: "KORAPAY_PAYOUT_OUTCOME_UNKNOWN", entityType: "Withdrawal", entityId: withdrawalId, ipAddress, details: { statusCode, outcome: "UNKNOWN" } }).catch(() => undefined);
    return { changed: false, status: "PROCESSING", outcomeUnknown: true as const };
  }

  // Step C: createPayout returned. The provider may have accepted the transfer;
  // persist that fact before attempting verification. No later error can release funds.
  await prisma.withdrawal.updateMany({ where: { id: withdrawalId, status: "PROCESSING", payoutState: "SUBMITTING" }, data: { providerReference: submitted.providerReference, payoutState: "ACCEPTED", payoutProviderFeeKobo: submitted.feeKobo ?? null, payoutFailureReason: null } });
  await audit({ actorId, action: "KORAPAY_PAYOUT_SUBMITTED", entityType: "Withdrawal", entityId: withdrawalId, ipAddress, details: { reference: claimed.item.reference, providerReference: submitted.providerReference, responseStatus: submitted.status } }).catch(error => console.error("Payout submission audit failed", error instanceof Error ? error.message : "unknown error"));

  // Step D: verification and settlement are separate failure domains. Any failure here
  // leaves PROCESSING + ACCEPTED for webhook/reconciliation; never classify it as a POST rejection.
  let verified;
  try {
    verified = await provider.verifyPayout(claimed.item.reference);
  } catch (error) {
    await prisma.withdrawal.update({ where: { id: withdrawalId }, data: { payoutLastCheckedAt: new Date(), payoutFailureReason: `Payout was submitted; verification is pending: ${error instanceof Error ? error.message.slice(0, 400) : "verification error"}` } }).catch(() => undefined);
    await audit({ actorId, action: "KORAPAY_PAYOUT_VERIFICATION_PENDING", entityType: "Withdrawal", entityId: withdrawalId, ipAddress, details: { providerReference: submitted.providerReference } }).catch(() => undefined);
    return { changed: false, status: "PROCESSING", providerReference: submitted.providerReference, pending: true as const, outcomeUnknown: false as const };
  }

  try {
    const settled = await settleVerifiedPayout(withdrawalId, verified, actorId, ipAddress);
    return { ...settled, providerReference: submitted.providerReference, outcomeUnknown: false as const };
  } catch (error) {
    await prisma.withdrawal.update({ where: { id: withdrawalId }, data: { payoutLastCheckedAt: new Date(), payoutFailureReason: `Provider submission was accepted; settlement is pending reconciliation: ${error instanceof Error ? error.message.slice(0, 400) : "settlement error"}` } }).catch(() => undefined);
    await audit({ actorId, action: "KORAPAY_PAYOUT_SETTLEMENT_PENDING", entityType: "Withdrawal", entityId: withdrawalId, ipAddress, details: { providerReference: submitted.providerReference } }).catch(() => undefined);
    return { changed: false, status: "PROCESSING", providerReference: submitted.providerReference, pending: true as const, outcomeUnknown: false as const };
  }
}

export async function reconcileKorapayPayout(withdrawalId: string, actorId?: string, ipAddress?: string) {
  const item = await prisma.withdrawal.findUnique({ where: { id: withdrawalId } });
  if (!item) throw Object.assign(new Error("Withdrawal not found."), { statusCode: 404 });
  if (item.status !== "PROCESSING" || !["SUBMITTING", "ACCEPTED", "UNKNOWN", "MISMATCH", "NOT_FOUND_AT_PROVIDER"].includes(item.payoutState)) throw Object.assign(new Error("Only an in-flight payout can be reconciled."), { statusCode: 409 });
  const provider = getPayoutProvider();
  if (!provider) throw Object.assign(new Error("Korapay payouts are disabled."), { statusCode: 503 });
  let verified;
  try {
    verified = await provider.verifyPayout(item.reference);
  } catch (error) {
    const statusCode = Number((error as { statusCode?: number })?.statusCode ?? 0);
    if (statusCode !== 404) throw error;
    const now = new Date();
    const graceElapsed = !!item.payoutSubmittedAt && now.getTime() - item.payoutSubmittedAt.getTime() >= env.PAYOUT_NOT_FOUND_GRACE_HOURS * 60 * 60 * 1000;
    const notFound = await prisma.$transaction(async tx => {
      const owner = await tx.withdrawal.findUnique({ where: { id: item.id }, select: { userId: true } });
      if (!owner) return { status: "MISSING", payoutNotFoundCount: 0 };
      await lockUser(tx, owner.userId);
      await tx.$queryRaw`SELECT id FROM "Withdrawal" WHERE id = ${item.id} FOR UPDATE`;
      const current = await tx.withdrawal.findUnique({ where: { id: item.id } });
      if (!current || current.status !== "PROCESSING") return { status: current?.status ?? "MISSING", payoutNotFoundCount: current?.payoutNotFoundCount ?? 0 };
      const updated = await tx.withdrawal.update({ where: { id: item.id }, data: { payoutLastCheckedAt: now, payoutNotFoundCount: { increment: 1 }, ...(graceElapsed ? { payoutState: "NOT_FOUND_AT_PROVIDER" } : {}) } });
      return { status: updated.status, payoutNotFoundCount: updated.payoutNotFoundCount };
    });
    return { changed: false, pending: notFound.status === "PROCESSING", notFoundAtProvider: notFound.status === "PROCESSING" && graceElapsed, payoutNotFoundCount: notFound.payoutNotFoundCount, status: notFound.status, reference: item.reference };
  }
  const result = await settleVerifiedPayout(item.id, verified, actorId, ipAddress);
  await prisma.withdrawal.update({ where: { id: item.id }, data: { payoutLastCheckedAt: new Date(), providerReference: verified.reference } });
  await audit({ actorId, action: "KORAPAY_PAYOUT_RECONCILED", entityType: "Withdrawal", entityId: item.id, ipAddress, details: { status: result.status, pending: !!result.pending, mismatch: !!result.mismatch } }).catch(error => console.error("Payout reconciliation audit failed", error instanceof Error ? error.message : "unknown error"));
  return { ...result, reference: item.reference };
}

export async function markKorapayPayoutNotSent(withdrawalId: string, actorId: string, note: string, ipAddress?: string) {
  const cleanNote = note.trim();
  if (cleanNote.length < 10) throw Object.assign(new Error("A note of at least 10 characters is required."), { statusCode: 422 });
  const item = await prisma.withdrawal.findUnique({ where: { id: withdrawalId } });
  if (!item) throw Object.assign(new Error("Withdrawal not found."), { statusCode: 404 });
  if (item.status !== "PROCESSING" || !["UNKNOWN", "NOT_FOUND_AT_PROVIDER"].includes(item.payoutState) || !item.payoutSubmittedAt || Date.now() - item.payoutSubmittedAt.getTime() < env.PAYOUT_NOT_FOUND_GRACE_HOURS * 60 * 60 * 1000) {
    throw Object.assign(new Error("This payout is not eligible for a not-sent decision. The provider grace period must have elapsed."), { statusCode: 409 });
  }
  const independentResolution = checkHighValuePayoutApproval({
    amountKobo: item.amountKobo,
    thresholdKobo: getSetting("ADMIN_DUAL_APPROVAL_THRESHOLD_KOBO"),
    actorId,
    approvedById: item.approvedById,
    payoutInitiatedById: item.payoutInitiatedById,
    requireDifferentFromInitiator: true,
  });
  if (!independentResolution.ok) throw Object.assign(
    new Error(independentResolution.reason === "SAME_ADMIN_NOT_ALLOWED"
      ? "A different administrator must resolve this high-value payout than the administrator who approved or initiated it."
      : "This high-value payout has no complete independent approval history and cannot be released automatically."),
    { statusCode: independentResolution.reason === "SAME_ADMIN_NOT_ALLOWED" ? 403 : 409, errorCode: independentResolution.reason },
  );
  const provider = getPayoutProvider();
  if (!provider) throw Object.assign(new Error("Korapay payouts are disabled."), { statusCode: 503 });
  try {
    const verified = await provider.verifyPayout(item.reference);
    const match = checkPayoutMatches({ reference: item.reference, amountKobo: item.amountKobo, currency: "NGN" }, verified);
    if (!match.ok) throw Object.assign(new Error("Korapay returned details that do not match this withdrawal. Funds remain reserved."), { statusCode: 409 });
    if (!verified.failed) throw Object.assign(new Error("Korapay did not confirm a failed payout. Funds remain reserved."), { statusCode: 409 });
    const settled = await settleVerifiedPayout(item.id, verified, actorId, ipAddress);
    if (settled.status !== "FAILED") throw Object.assign(new Error("The payout was not settled as failed."), { statusCode: 409 });
  } catch (error) {
    if (Number((error as { statusCode?: number })?.statusCode ?? 0) !== 404) throw error;
    const now = new Date();
    await prisma.$transaction(async tx => {
      const owner = await tx.withdrawal.findUnique({ where: { id: item.id }, select: { userId: true } });
      if (!owner) throw Object.assign(new Error("Withdrawal not found."), { statusCode: 404 });
      await lockUser(tx, owner.userId);
      await tx.$queryRaw`SELECT id FROM "Withdrawal" WHERE id = ${item.id} FOR UPDATE`;
      const current = await tx.withdrawal.findUnique({ where: { id: item.id } });
      if (!current || current.status !== "PROCESSING" || !["UNKNOWN", "NOT_FOUND_AT_PROVIDER"].includes(current.payoutState)) throw Object.assign(new Error("Withdrawal changed while it was being reviewed."), { statusCode: 409 });
      await tx.withdrawal.update({ where: { id: current.id }, data: { status: "FAILED", payoutState: "FAILED", payoutLastCheckedAt: now, payoutFailureReason: `Admin confirmed not sent after provider returned 404. ${cleanNote}`, adminNote: cleanNote, reviewedById: actorId, reviewedAt: now } });
      await notify(tx, { userId: current.userId, category: "WITHDRAWAL", title: "Withdrawal not sent", message: `Your withdrawal ${current.reference} was confirmed as not sent after provider verification. The reserved amount is available in your wallet again.` });
    });
  }
  await audit({ actorId, action: "KORAPAY_PAYOUT_MARKED_NOT_SENT", entityType: "Withdrawal", entityId: item.id, ipAddress, details: { note: cleanNote } });
  return { status: "FAILED", payoutState: "FAILED" };
}

export async function processKorapayPayoutWebhook(rawBody: Buffer, signature: string | undefined, ipAddress?: string) {
  const provider = getPayoutProvider();
  if (!provider) return { accepted: false as const, reason: "PAYOUTS_DISABLED" };
  const event = provider.parsePayoutWebhook(rawBody);
  if (!event) return { accepted: false as const, reason: "INVALID_EVENT" };
  const payloadHash = createHash("sha256").update(rawBody).digest("hex");
  if (!signature || !provider.verifyPayoutWebhookSignature(rawBody, signature)) {
    recordInvalidWebhookSignature(PROVIDER);
    return { accepted: false as const, reason: "INVALID_SIGNATURE" };
  }
  try {
    await prisma.providerEvent.create({ data: { provider: PROVIDER, providerEventId: event.eventId, eventType: event.eventType, reference: event.reference, signatureValid: true, payloadHash } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const prior = await prisma.providerEvent.findUnique({ where: { provider_providerEventId: { provider: PROVIDER, providerEventId: event.eventId } } });
      if (!prior || !["ERROR", "RECEIVED"].includes(prior.processingStatus)) return { accepted: true as const, duplicate: true };
      await prisma.providerEvent.update({ where: { id: prior.id }, data: { processingStatus: "RECEIVED", processingError: null } });
    } else throw error;
  }
  try {
    const item = await prisma.withdrawal.findUnique({ where: { reference: event.reference } });
    if (!item) {
      await prisma.providerEvent.update({ where: { provider_providerEventId: { provider: PROVIDER, providerEventId: event.eventId } }, data: { processingStatus: "UNMATCHED", processingError: "No matching withdrawal." } });
      return { accepted: true as const, unmatched: true };
    }
    // Never debit from the webhook body alone. Verify the same server-generated reference against Kora.
    const verified = await provider.verifyPayout(item.reference);
    if (event.currency !== "NGN" || event.amountKobo !== item.amountKobo) {
      await prisma.withdrawal.updateMany({ where: { id: item.id, status: "PROCESSING" }, data: { payoutState: "MISMATCH", payoutFailureReason: "Webhook amount or currency mismatch; payout held for manual reconciliation." } });
      await prisma.providerEvent.update({ where: { provider_providerEventId: { provider: PROVIDER, providerEventId: event.eventId } }, data: { processingStatus: "MISMATCH", processingError: "Webhook amount/currency mismatch.", processedAt: new Date() } });
      await audit({ action: "KORAPAY_PAYOUT_WEBHOOK_MISMATCH", entityType: "Withdrawal", entityId: item.id, ipAddress, details: { eventType: event.eventType } });
      return { accepted: true as const, mismatch: true };
    }
    const settled = await settleVerifiedPayout(item.id, { ...verified, feeKobo: event.feeKobo ?? verified.feeKobo }, undefined, ipAddress);
    await prisma.providerEvent.update({ where: { provider_providerEventId: { provider: PROVIDER, providerEventId: event.eventId } }, data: { processingStatus: settled.mismatch ? "MISMATCH" : settled.pending ? "PENDING_VERIFICATION" : settled.status === "PAID" ? "PROCESSED" : settled.status === "FAILED" ? "PAYOUT_FAILED" : "ALREADY_SETTLED", processedAt: new Date() } });
    return { accepted: true as const, ...settled };
  } catch (error) {
    await prisma.providerEvent.update({ where: { provider_providerEventId: { provider: PROVIDER, providerEventId: event.eventId } }, data: { processingStatus: "ERROR", processingError: error instanceof Error ? error.message.slice(0, 500) : "Unknown payout webhook error" } }).catch(() => undefined);
    throw error;
  }
}


/** Periodic reconciliation queries Korapay. Never retry a payout POST after a timeout or unknown result. */
export async function reconcileDueKorapayPayouts() {
  if (!getPayoutProvider()) return { checked: 0 };
  const due = await prisma.withdrawal.findMany({ where: { status: "PROCESSING", payoutProvider: PROVIDER, payoutState: { in: ["SUBMITTING", "ACCEPTED", "UNKNOWN", "MISMATCH", "NOT_FOUND_AT_PROVIDER"] }, OR: [{ payoutLastCheckedAt: null }, { payoutLastCheckedAt: { lt: new Date(Date.now() - 2 * 60_000) } }] }, select: { id: true }, take: 50, orderBy: { updatedAt: "asc" } });
  let checked = 0;
  for (const item of due) {
    try { await reconcileKorapayPayout(item.id); checked++; }
    catch (error) { console.error("Korapay payout reconciliation failed", item.id, error instanceof Error ? error.message : "unknown error"); }
  }
  return { checked };
}
