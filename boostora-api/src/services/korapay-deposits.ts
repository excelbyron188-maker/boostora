import { createHash } from "crypto";
import { recordInvalidWebhookSignature } from "../lib/webhook-abuse";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { getPaymentProvider } from "../integrations/registry";
import { checkPaymentMatchesOrder } from "../lib/payment-rules";
import { notify } from "./notifications";
import { audit } from "./audit";

const PROVIDER = "korapay";

async function recordAmountMismatch(input: { intentId: string; reference: string; expectedAmountKobo: number; verifiedAmountKobo: number; ipAddress?: string }) {
  const direction = input.verifiedAmountKobo < input.expectedAmountKobo ? "UNDERPAID" : "OVERPAID";
  const changed = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "DepositIntent" WHERE id = ${input.intentId} FOR UPDATE`;
    const current = await tx.depositIntent.findUnique({ where: { id: input.intentId } });
    if (!current || current.status === "COMPLETED" || (current.status === "FAILED" && current.failureReason?.startsWith("Admin marked for refund in Korapay dashboard."))) return false;
    const duplicate = current.status === "AMOUNT_MISMATCH" && current.verifiedAmountKobo === input.verifiedAmountKobo && current.mismatchDirection === direction;
    if (duplicate) return false;
    await tx.depositIntent.update({ where: { id: input.intentId }, data: { status: "AMOUNT_MISMATCH", verifiedAmountKobo: input.verifiedAmountKobo, mismatchDirection: direction, failureReason: `Korapay verified ${direction.toLowerCase()} amount. No wallet credit was made.` } });
    const admins = await tx.user.findMany({ where: { accountType: "ADMIN", status: "ACTIVE" }, select: { id: true } });
    for (const admin of admins) await notify(tx, { userId: admin.id, category: "SECURITY", title: "Korapay deposit amount mismatch", message: `Deposit ${input.reference} expected ${input.expectedAmountKobo} kobo but Korapay verified ${input.verifiedAmountKobo} kobo (${direction}). No wallet credit was made.` });
    return true;
  });
  if (changed) await audit({ action: "KORAPAY_DEPOSIT_AMOUNT_MISMATCH", entityType: "DepositIntent", entityId: input.intentId, ipAddress: input.ipAddress, details: { reference: input.reference, expectedAmountKobo: input.expectedAmountKobo, verifiedAmountKobo: input.verifiedAmountKobo, direction } });
  return direction;
}

export async function processKorapayWebhook(rawBody: Buffer, signature: string | undefined, ipAddress?: string) {
  const provider = getPaymentProvider();
  if (!provider || provider.name !== PROVIDER) return { accepted: false as const, reason: "PAYMENTS_DISABLED" };
  const event = provider.parseWebhook(rawBody);
  if (!event) return { accepted: false as const, reason: "INVALID_EVENT" };
  const payloadHash = createHash("sha256").update(rawBody).digest("hex");
  if (!signature || !provider.verifyWebhookSignature(rawBody, signature)) {
    recordInvalidWebhookSignature(PROVIDER);
    return { accepted: false as const, reason: "INVALID_SIGNATURE" };
  }
  try {
    await prisma.providerEvent.create({ data: { provider: PROVIDER, providerEventId: event.eventId, eventType: event.eventType, reference: event.reference, signatureValid: true, payloadHash } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const prior = await prisma.providerEvent.findUnique({ where: { provider_providerEventId: { provider: PROVIDER, providerEventId: event.eventId } } });
      if (!prior || !["ERROR", "RECEIVED"].includes(prior.processingStatus)) return { accepted: true as const, duplicate: true };
      // A previous delivery failed transiently (for example, Korapay verification timed out). Reprocess it.
      await prisma.providerEvent.update({ where: { id: prior.id }, data: { processingStatus: "RECEIVED", processingError: null } });
    } else throw error;
  }
  try {
    const intent = await prisma.depositIntent.findUnique({ where: { reference: event.reference } });
    if (!intent || intent.provider !== PROVIDER) {
      await prisma.providerEvent.update({ where: { provider_providerEventId: { provider: PROVIDER, providerEventId: event.eventId } }, data: { processingStatus: "UNMATCHED", processingError: "No matching deposit intent." } });
      return { accepted: true as const, unmatched: true };
    }
    if (event.eventType === "charge.failed" || !event.paid) {
      if (intent.status !== "COMPLETED") await prisma.depositIntent.update({ where: { id: intent.id }, data: { status: "FAILED", failureReason: "Korapay reported an unsuccessful charge." } });
      await prisma.providerEvent.update({ where: { provider_providerEventId: { provider: PROVIDER, providerEventId: event.eventId } }, data: { processingStatus: "FAILED_PAYMENT", processedAt: new Date() } });
      return { accepted: true as const, paid: false };
    }
    // Never credit from the callback payload alone. Query Korapay independently using our server-side reference.
    const verified = await provider.verifyTransaction(intent.reference);
    const check = checkPaymentMatchesOrder(
      { reference: intent.reference, amountKobo: intent.expectedAmountKobo, currency: "NGN" },
      { reference: verified.reference, amountKobo: verified.amountKobo, currency: verified.currency, paid: verified.paid },
    );
    if (!check.ok && check.reason === "NOT_PAID") {
      // The callback can race the provider's query index. Keep the event retryable; Kora retries non-200 responses.
      throw new Error("Korapay has not yet exposed a final successful charge status; retry webhook verification.");
    }
    if (!check.ok && check.reason === "AMOUNT_MISMATCH" && verified.reference === intent.reference && verified.currency === "NGN" && verified.paid) {
      const direction = await recordAmountMismatch({ intentId: intent.id, reference: intent.reference, expectedAmountKobo: intent.expectedAmountKobo, verifiedAmountKobo: verified.amountKobo, ipAddress });
      await prisma.providerEvent.update({ where: { provider_providerEventId: { provider: PROVIDER, providerEventId: event.eventId } }, data: { processingStatus: "MISMATCH", processingError: direction, processedAt: new Date() } });
      return { accepted: true as const, mismatch: direction };
    }
    if (!check.ok || event.reference !== intent.reference || event.currency !== "NGN" || event.amountKobo !== intent.expectedAmountKobo) {
      const reason = !check.ok ? check.reason : event.currency !== "NGN" ? "WEBHOOK_CURRENCY_MISMATCH" : "WEBHOOK_AMOUNT_MISMATCH";
      await prisma.depositIntent.update({ where: { id: intent.id }, data: { failureReason: `Payment verification mismatch: ${reason}` } });
      await prisma.providerEvent.update({ where: { provider_providerEventId: { provider: PROVIDER, providerEventId: event.eventId } }, data: { processingStatus: "MISMATCH", processingError: reason, processedAt: new Date() } });
      await audit({ action: "KORAPAY_DEPOSIT_MISMATCH", entityType: "DepositIntent", entityId: intent.id, ipAddress, details: { reason, reference: intent.reference } });
      return { accepted: true as const, mismatch: reason };
    }
    const ledgerReference = `DEP-korapay-${intent.reference}`;
    const credited = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM "DepositIntent" WHERE id = ${intent.id} FOR UPDATE`;
      const current = await tx.depositIntent.findUniqueOrThrow({ where: { id: intent.id } });
      if (current.status === "COMPLETED") return false;
      const prior = await tx.walletTransaction.findUnique({ where: { reference: ledgerReference } });
      if (prior) {
        await tx.depositIntent.update({ where: { id: intent.id }, data: { status: "COMPLETED", verifiedAt: new Date(), completedAt: prior.createdAt, providerReference: verified.providerReference } });
        return false;
      }
      const ledger = await tx.walletTransaction.create({ data: { userId: current.userId, type: "DEPOSIT", status: "COMPLETED", amountKobo: current.expectedAmountKobo, reference: ledgerReference, description: "Korapay-confirmed advertiser wallet deposit", relatedEntityId: current.id, metadata: { provider: PROVIDER, providerReference: verified.providerReference, providerEventId: event.eventId, currency: "NGN" } } });
      await notify(tx, { userId: current.userId, category: "WALLET", title: "Wallet funded", message: `Your Korapay deposit of ₦${(current.expectedAmountKobo / 100).toLocaleString("en-NG")} has been confirmed. Reference: ${current.reference}` });
      await tx.depositIntent.update({ where: { id: current.id }, data: { status: "COMPLETED", providerReference: verified.providerReference, verifiedAt: new Date(), completedAt: new Date(), failureReason: null } });
      return true;
    });
    await prisma.providerEvent.update({ where: { provider_providerEventId: { provider: PROVIDER, providerEventId: event.eventId } }, data: { processingStatus: credited ? "PROCESSED" : "ALREADY_CREDITED", processedAt: new Date() } });
    if (credited) await audit({ action: "KORAPAY_DEPOSIT_CREDITED", entityType: "DepositIntent", entityId: intent.id, ipAddress, details: { amountKobo: intent.expectedAmountKobo, reference: intent.reference } });
    return { accepted: true as const, credited };
  } catch (error) {
    await prisma.providerEvent.update({ where: { provider_providerEventId: { provider: PROVIDER, providerEventId: event.eventId } }, data: { processingStatus: "ERROR", processingError: error instanceof Error ? error.message.slice(0, 500) : "Unknown processing error" } }).catch(() => undefined);
    throw error;
  }
}

export async function reconcileKorapayDeposit(intentId: string, actorId: string, ipAddress?: string) {
  const intent = await prisma.depositIntent.findUnique({ where: { id: intentId } });
  if (!intent) throw Object.assign(new Error("Deposit intent not found."), { statusCode: 404 });
  const provider = getPaymentProvider();
  if (!provider) throw Object.assign(new Error("Korapay payments are disabled."), { statusCode: 503 });
  const verified = await provider.verifyTransaction(intent.reference);
  const check = checkPaymentMatchesOrder({ reference: intent.reference, amountKobo: intent.expectedAmountKobo, currency: "NGN" }, { reference: verified.reference, amountKobo: verified.amountKobo, currency: verified.currency, paid: verified.paid });
  if (!check.ok) {
    if (check.reason === "AMOUNT_MISMATCH" && verified.reference === intent.reference && verified.currency === "NGN" && verified.paid) {
      const direction = await recordAmountMismatch({ intentId: intent.id, reference: intent.reference, expectedAmountKobo: intent.expectedAmountKobo, verifiedAmountKobo: verified.amountKobo, ipAddress });
      return { reconciled: false, reason: "AMOUNT_MISMATCH", direction, verifiedAmountKobo: verified.amountKobo };
    }
    return { reconciled: false, reason: check.reason };
  }
  const ledgerReference = `DEP-korapay-${intent.reference}`;
  const credited = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "DepositIntent" WHERE id = ${intent.id} FOR UPDATE`;
    const current = await tx.depositIntent.findUniqueOrThrow({ where: { id: intent.id } });
    if (current.status === "COMPLETED" || await tx.walletTransaction.findUnique({ where: { reference: ledgerReference } })) return false;
    const ledger = await tx.walletTransaction.create({ data: { userId: current.userId, type: "DEPOSIT", status: "COMPLETED", amountKobo: current.expectedAmountKobo, reference: ledgerReference, description: "Korapay-reconciled advertiser wallet deposit", relatedEntityId: current.id, metadata: { provider: PROVIDER, providerReference: verified.providerReference, reconciliation: true } } });
    await notify(tx, { userId: current.userId, category: "WALLET", title: "Wallet funded", message: `Your Korapay deposit has been confirmed. Reference: ${current.reference}` });
    await tx.depositIntent.update({ where: { id: current.id }, data: { status: "COMPLETED", providerReference: verified.providerReference, verifiedAt: new Date(), completedAt: new Date(), failureReason: null } });
    return true;
  });
  await audit({ actorId, action: credited ? "KORAPAY_DEPOSIT_RECONCILED" : "KORAPAY_DEPOSIT_ALREADY_CREDITED", entityType: "DepositIntent", entityId: intent.id, ipAddress, details: { amountKobo: intent.expectedAmountKobo } });
  return { reconciled: true, credited };
}

export async function resolveKorapayDepositMismatch(intentId: string, actorId: string, action: "CREDIT_VERIFIED_AMOUNT" | "MARK_REFUND_AT_PROVIDER", note: string, ipAddress?: string) {
  const cleanNote = note.trim();
  if (cleanNote.length < 10) throw Object.assign(new Error("A note of at least 10 characters is required."), { statusCode: 422 });
  const intent = await prisma.depositIntent.findUnique({ where: { id: intentId } });
  if (!intent || intent.status !== "AMOUNT_MISMATCH") throw Object.assign(new Error("Only a deposit with an unresolved amount mismatch can be resolved."), { statusCode: 409 });
  if (action === "MARK_REFUND_AT_PROVIDER") {
    const updated = await prisma.depositIntent.updateMany({ where: { id: intent.id, status: "AMOUNT_MISMATCH" }, data: { status: "FAILED", failureReason: `Admin marked for refund in Korapay dashboard. ${cleanNote}` } });
    if (updated.count !== 1) throw Object.assign(new Error("This deposit mismatch was already resolved."), { statusCode: 409 });
    await audit({ actorId, action: "KORAPAY_DEPOSIT_MARKED_FOR_REFUND", entityType: "DepositIntent", entityId: intent.id, ipAddress, details: { note: cleanNote, verifiedAmountKobo: intent.verifiedAmountKobo } });
    return { resolved: true, action, credited: false };
  }

  const provider = getPaymentProvider();
  if (!provider || provider.name !== PROVIDER) throw Object.assign(new Error("Korapay payments are disabled."), { statusCode: 503 });
  const verified = await provider.verifyTransaction(intent.reference);
  if (!verified.paid || verified.reference !== intent.reference || verified.currency !== "NGN" || !Number.isSafeInteger(verified.amountKobo) || verified.amountKobo <= 0) {
    throw Object.assign(new Error("Fresh Korapay verification did not confirm a valid paid charge for this reference. No credit was made."), { statusCode: 409 });
  }
  const ledgerReference = `DEP-korapay-${intent.reference}`;
  const result = await prisma.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM "DepositIntent" WHERE id = ${intent.id} FOR UPDATE`;
    const current = await tx.depositIntent.findUniqueOrThrow({ where: { id: intent.id } });
    if (current.status !== "AMOUNT_MISMATCH") throw Object.assign(new Error("This deposit mismatch was already resolved."), { statusCode: 409 });
    const prior = await tx.walletTransaction.findUnique({ where: { reference: ledgerReference } });
    if (prior) throw Object.assign(new Error("A ledger entry already exists for this deposit. Manual review is required; no additional credit was made."), { statusCode: 409 });
    await tx.walletTransaction.create({ data: { userId: current.userId, type: "DEPOSIT", status: "COMPLETED", amountKobo: verified.amountKobo, reference: ledgerReference, description: "Admin-resolved Korapay deposit credited at provider-verified amount", relatedEntityId: current.id, metadata: { provider: PROVIDER, providerReference: verified.providerReference, verifiedAmountKobo: verified.amountKobo, adminResolution: true, note: cleanNote } } });
    await tx.depositIntent.update({ where: { id: current.id }, data: { status: "COMPLETED", verifiedAmountKobo: verified.amountKobo, mismatchDirection: null, providerReference: verified.providerReference, verifiedAt: new Date(), completedAt: new Date(), failureReason: `Admin credited provider-verified amount. ${cleanNote}` } });
    await notify(tx, { userId: current.userId, category: "WALLET", title: "Deposit credited after review", message: `A provider-verified Korapay deposit of ₦${(verified.amountKobo / 100).toLocaleString("en-NG")} was credited after admin review. Reference: ${current.reference}` });
    return { credited: true, amountKobo: verified.amountKobo };
  });
  await audit({ actorId, action: "KORAPAY_DEPOSIT_MISMATCH_RESOLVED", entityType: "DepositIntent", entityId: intent.id, ipAddress, details: { note: cleanNote, amountKobo: verified.amountKobo } });
  return { resolved: true, action, ...result };
}
