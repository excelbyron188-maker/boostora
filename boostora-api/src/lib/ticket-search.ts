/**
 * Stage 34: which tickets the admin list returns. Pure, so it can be tested without a database.
 * Without `q` the behaviour is exactly what it was before: one status, OPEN by default.
 * With `q` and no status, every status is searched. Subject and username only; message bodies are never searched.
 */
import { z } from "zod";
import type { Prisma, TicketStatus } from "@prisma/client";

const STATUSES = ["OPEN", "IN_PROGRESS", "AWAITING_USER", "RESOLVED", "CLOSED"] as const;
const schema = z.object({
  status: z.enum(STATUSES).optional(),
  q: z.string().trim().max(100).optional().transform(v => (v && v.length >= 2 ? v : undefined)),
});

export function ticketListFilter(query: unknown): { ok: true; where: Prisma.SupportTicketWhereInput; q: string | undefined } | { ok: false } {
  const parsed = schema.safeParse(query);
  if (!parsed.success) return { ok: false };
  const { q } = parsed.data;
  const status = (parsed.data.status ?? (q ? undefined : "OPEN")) as TicketStatus | undefined;
  return {
    ok: true,
    q,
    where: {
      ...(status ? { status } : {}),
      ...(q ? { OR: [{ subject: { contains: q, mode: "insensitive" } }, { user: { username: { contains: q, mode: "insensitive" } } }] } : {}),
    },
  };
}
