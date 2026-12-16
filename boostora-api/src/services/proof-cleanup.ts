import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { getStorageByName } from "../integrations/registry";
import { canClaimProofDeletion, decideProofPurge } from "../lib/storage-rules";

/**
 * Proof assets are retained while any submission is awaiting review. A short DB lease serializes
 * new attachments against deletion: submit locks UploadedFile before attaching; cleanup locks the
 * same row, checks pending references, and sets deletingAt before calling the external provider.
 * The provider call is deliberately outside the transaction. A crashed worker's lease can be
 * reclaimed after five minutes; provider deletes are idempotent.
 */

type FileRow = { id: string; key: string; storage: string; storageRef: string | null };
const DELETE_LEASE_MS = 5 * 60_000;

async function claimForDeletion(fileId: string, mode: "reviewed" | "orphan", now = new Date()): Promise<(FileRow & { leaseAt: Date }) | null> {
  return prisma.$transaction(async tx => {
    await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "UploadedFile" WHERE "id" = ${fileId} FOR UPDATE`;
    const f = await tx.uploadedFile.findUnique({ where: { id: fileId } });
    if (!f) return null;
    const [pendingRefs, totalRefs] = await Promise.all([
      tx.taskSubmission.count({ where: { proofFileKey: f.key, status: "PENDING" } }),
      tx.taskSubmission.count({ where: { proofFileKey: f.key } }),
    ]);
    const graceMs = env.PROOF_ORPHAN_HOURS * 3_600_000;
    if (!canClaimProofDeletion({
      deletedAt: f.deletedAt, deletingAt: f.deletingAt, supportTicketId: f.supportTicketId,
      pendingRefs, totalRefs, ageMs: now.getTime() - f.createdAt.getTime(), orphanGraceMs: graceMs,
      leaseAgeMs: f.deletingAt ? now.getTime() - f.deletingAt.getTime() : Number.POSITIVE_INFINITY,
      leaseMs: DELETE_LEASE_MS, mode,
    })) return null;

    const leaseAt = now;
    await tx.uploadedFile.update({ where: { id: f.id }, data: { deletingAt: leaseAt } });
    return { id: f.id, key: f.key, storage: f.storage, storageRef: f.storageRef, leaseAt };
  });
}

/** Delete one claimed file. The DB proof references are cleared only after provider deletion succeeds. */
async function removeClaimedFile(f: FileRow & { leaseAt: Date }) {
  try {
    await getStorageByName(f.storage).remove({ key: f.key, ref: f.storageRef });
    await prisma.$transaction(async tx => {
      // Preserve proofFileHash on submissions and UploadedFile.sha256 for duplicate detection.
      await tx.taskSubmission.updateMany({
        where: { proofFileKey: f.key, status: { not: "PENDING" } },
        data: { proofFileKey: null },
      });
      await tx.uploadedFile.updateMany({
        where: { id: f.id, deletedAt: null, deletingAt: f.leaseAt },
        data: { deletedAt: new Date(), deletingAt: null, storage: "deleted", storageRef: null, mimeType: "application/octet-stream", sizeBytes: 0 },
      });
    });
  } catch (error) {
    // Keep the lease: readers and new submissions must not regain access after final review.
    // Once the five-minute lease expires, a later sweep can reclaim it and retry idempotently.
    throw error;
  }
}

/**
 * Called after final review. If another submission using the same image is still pending, it is
 * retained. Otherwise it is deleted and its proofFileKey references are removed.
 */
export async function purgeProofForSubmission(submissionId: string): Promise<"purged" | "kept" | "none"> {
  const s = await prisma.taskSubmission.findUnique({ where: { id: submissionId }, select: { proofFileKey: true, status: true } });
  if (!s?.proofFileKey || s.status === "PENDING") return "none";
  const f = await prisma.uploadedFile.findUnique({ where: { key: s.proofFileKey } });
  if (!f || f.deletedAt || f.supportTicketId) return "none";
  const claim = await claimForDeletion(f.id, "reviewed");
  if (!claim) {
    const pending = await prisma.taskSubmission.count({ where: { proofFileKey: s.proofFileKey, status: "PENDING" } });
    return pending > 0 ? "kept" : "none";
  }
  await removeClaimedFile(claim);
  return "purged";
}

/** A storage problem never fails the review: cleanup logs it and the durable sweep retries later. */
export async function purgeProofForSubmissionSafely(submissionId: string) {
  try { return await purgeProofForSubmission(submissionId); }
  catch (e) { console.error(`Could not delete the screenshot of submission ${submissionId} (the cleanup job will retry):`, (e as Error).message); return "failed" as const; }
}

export type SweepResult = { scanned: number; purgedReviewed: number; purgedOrphans: number; keptPending: number; failed: number };

/** Durable safety sweep for reviewed assets and expired unattached uploads. */
export async function sweepProofFiles(opts: { pageSize?: number; maxPages?: number; now?: number } = {}): Promise<SweepResult> {
  const pageSize = opts.pageSize ?? 200, maxPages = opts.maxPages ?? 50, now = opts.now ?? Date.now();
  const orphanGraceMs = env.PROOF_ORPHAN_HOURS * 3_600_000;
  const out: SweepResult = { scanned: 0, purgedReviewed: 0, purgedOrphans: 0, keptPending: 0, failed: 0 };
  let lastId: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const files = await prisma.uploadedFile.findMany({
      where: { deletedAt: null, supportTicketId: null, ...(lastId ? { id: { gt: lastId } } : {}) },
      orderBy: { id: "asc" }, take: pageSize,
    });
    if (!files.length) break;
    lastId = files[files.length - 1].id;
    for (const f of files) {
      out.scanned++;
      const refs = await prisma.taskSubmission.findMany({ where: { proofFileKey: f.key }, select: { status: true } });
      const pendingRefs = refs.filter(r => r.status === "PENDING").length;
      const decision = decideProofPurge({ pendingRefs, totalRefs: refs.length, ageMs: now - f.createdAt.getTime(), orphanGraceMs });
      if (decision === "KEEP_PENDING") { out.keptPending++; continue; }
      if (decision === "KEEP_NEW_ORPHAN") continue;
      try {
        const claim = await claimForDeletion(f.id, decision === "PURGE_REVIEWED" ? "reviewed" : "orphan", new Date(now));
        if (!claim) {
          const stillPending = await prisma.taskSubmission.count({ where: { proofFileKey: f.key, status: "PENDING" } });
          if (stillPending > 0) out.keptPending++;
          continue;
        }
        await removeClaimedFile(claim);
        if (decision === "PURGE_REVIEWED") out.purgedReviewed++; else out.purgedOrphans++;
      } catch (e) {
        out.failed++;
        console.error(`Could not delete stored screenshot ${f.key}:`, (e as Error).message);
      }
    }
    if (files.length < pageSize) break;
  }
  return out;
}
