-- Stage 32 — optional record pointer on notifications.
-- NOT applied automatically and NOT a Prisma migration (the project has no migrations directory yet; see Stage 25A).
-- Purely additive: two nullable columns, no default, no rewrite of existing rows, no data touched.
-- Run against a disposable database first. Back up before running on a real one.

-- Apply
ALTER TABLE "Notification" ADD COLUMN "entityType" TEXT, ADD COLUMN "entityId" TEXT;

-- Roll back (safe: the app treats missing pointers as "no deep link")
-- ALTER TABLE "Notification" DROP COLUMN "entityType", DROP COLUMN "entityId";
