import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { redactDetails } from "../lib/audit-redact";

export async function audit(input: {
  actorId?: string; action: string; entityType: string; entityId?: string;
  ipAddress?: string; userAgent?: string; details?: Record<string, unknown>;
}) {
  await prisma.auditLog.create({ data: {
    actorId: input.actorId, action: input.action, entityType: input.entityType,
    entityId: input.entityId, ipAddress: input.ipAddress, userAgent: input.userAgent,
    details: input.details === undefined ? undefined : (redactDetails(input.details) as Prisma.InputJsonValue),
  }});
}
