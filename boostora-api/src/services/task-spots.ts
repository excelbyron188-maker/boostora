import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";

/** A cancelled or rejected submission gives its spot back. Call in the same transaction that changes the submission. */
export function releaseSpot(tx: Prisma.TransactionClient, taskId: string) {
  return tx.task.updateMany({ where: { id: taskId, takenCount: { gt: 0 } }, data: { takenCount: { decrement: 1 } } });
}

/** Tasks that were created by hand with an expiry date are archived once it passes. Campaign tasks follow their campaign instead. */
export async function expireDueTasks() {
  const r = await prisma.task.updateMany({ where: { status: "AVAILABLE", campaignId: null, expiresAt: { lte: new Date() } }, data: { status: "ARCHIVED" } });
  return r.count;
}
