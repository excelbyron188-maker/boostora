import { Router } from "express";
import { z } from "zod";
import { AccountType, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { authenticate, requireRole } from "../middleware/auth";
import { success, failure } from "../lib/http";
import { audit } from "../services/audit";
import { rateLimit } from "../lib/rate-limit";
import { Cell, MAX_REPORT_ROWS, koboToNaira, reportFileName, reportRange, toCsv } from "../lib/report-rules";

/**
 * Stage 41: financial reports for admins, mounted at /api/admin/reports. Read only: nothing here changes any record.
 * Every report takes ?from=YYYY-MM-DD&to=YYYY-MM-DD (UTC days, at most 366) and ?format=csv (default) or json.
 *   /transactions  wallet ledger (optional type, status)   /deposits   confirmed deposits   /withdrawals   withdrawal requests (optional status)
 *   /revenue       delivered work per day: advertiser value, earner rewards, platform margin
 * Reports hold at most 50,000 rows; a larger period is refused so the server is never asked to build an unbounded file.
 */
export const adminReportsRouter = Router();
adminReportsRouter.use(authenticate, requireRole(AccountType.ADMIN), rateLimit({ name: "admin-reports", max: 30, windowMs: 10 * 60_000 }));

const base = z.object({ from: z.string(), to: z.string(), format: z.enum(["csv", "json"]).default("csv") });
const txFilters = base.extend({ type: z.enum(["TASK_REWARD", "REFERRAL_REWARD", "DEPOSIT", "CAMPAIGN_DEBIT", "WITHDRAWAL", "REFUND", "ADJUSTMENT"]).optional(), status: z.enum(["PENDING", "COMPLETED", "FAILED", "REVERSED"]).optional() });
const wdFilters = base.extend({ status: z.enum(["PENDING", "APPROVED", "PROCESSING", "PAID", "REJECTED", "FAILED"]).optional() });

type Table = { name: string; headers: string[]; rows: Cell[][]; totals?: Record<string, unknown>; note?: string };

async function deliver(req: import("express").Request, res: import("express").Response, table: Table, from: string, to: string, format: "csv" | "json") {
  await audit({ actorId: req.authUser!.id, action: "REPORT_EXPORTED", entityType: "Report", ipAddress: req.ip, details: { report: table.name, from, to, rows: table.rows.length, format } });
  if (format === "json") return success(res, { report: table.name, from, to, headers: table.headers, rows: table.rows, totals: table.totals ?? {}, note: table.note ?? null });
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${reportFileName(table.name, from, to)}"`);
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).send(toCsv(table.headers, table.rows));
}
const tooMany = (res: import("express").Response) => failure(res, `This report has more than ${MAX_REPORT_ROWS.toLocaleString("en-NG")} rows. Choose a shorter period.`, 422, "REPORT_TOO_LARGE");

async function ledgerReport(req: import("express").Request, res: import("express").Response, forced: { type?: string }) {
  const f = txFilters.parse(req.query);
  const range = reportRange(f.from, f.to);
  if ("error" in range) return failure(res, range.error, 422, "INVALID_RANGE");
  const where: Prisma.WalletTransactionWhereInput = { createdAt: { gte: range.from, lt: range.to }, ...((forced.type ?? f.type) ? { type: (forced.type ?? f.type) as any } : {}), ...(f.status ? { status: f.status } : {}) };
  const items = await prisma.walletTransaction.findMany({ where, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: MAX_REPORT_ROWS + 1, select: { createdAt: true, reference: true, type: true, status: true, amountKobo: true, description: true, user: { select: { username: true, accountType: true } } } });
  if (items.length > MAX_REPORT_ROWS) return tooMany(res);
  const total = items.reduce((n, t) => n + t.amountKobo, 0);
  const name = forced.type === "DEPOSIT" ? "deposits" : "transactions";
  return deliver(req, res, {
    name, headers: ["Date (UTC)", "Reference", "Type", "Status", "Amount (NGN)", "Username", "Account type", "Description"],
    rows: items.map(t => [t.createdAt, t.reference, t.type, t.status, koboToNaira(t.amountKobo), t.user.username, t.user.accountType, t.description]),
    totals: { count: items.length, totalAmountKobo: total },
  }, f.from, f.to, f.format);
}

adminReportsRouter.get("/transactions", (req, res) => ledgerReport(req, res, {}));
adminReportsRouter.get("/deposits", (req, res) => ledgerReport(req, res, { type: "DEPOSIT" }));

adminReportsRouter.get("/withdrawals", async (req, res) => {
  const f = wdFilters.parse(req.query);
  const range = reportRange(f.from, f.to);
  if ("error" in range) return failure(res, range.error, 422, "INVALID_RANGE");
  const items = await prisma.withdrawal.findMany({ where: { createdAt: { gte: range.from, lt: range.to }, ...(f.status ? { status: f.status } : {}) }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: MAX_REPORT_ROWS + 1, select: { createdAt: true, reference: true, status: true, amountKobo: true, feeKobo: true, reviewedAt: true, adminNote: true, user: { select: { username: true } } } });
  if (items.length > MAX_REPORT_ROWS) return tooMany(res);
  // Bank account details are deliberately not part of any report.
  return deliver(req, res, {
    name: "withdrawals", headers: ["Requested (UTC)", "Reference", "Username", "Status", "Amount (NGN)", "Fee (NGN)", "Reviewed (UTC)", "Admin note"],
    rows: items.map(w => [w.createdAt, w.reference, w.user.username, w.status, koboToNaira(w.amountKobo), koboToNaira(w.feeKobo), w.reviewedAt, w.adminNote]),
    totals: { count: items.length, totalAmountKobo: items.reduce((n, w) => n + w.amountKobo, 0), totalFeeKobo: items.reduce((n, w) => n + w.feeKobo, 0) },
  }, f.from, f.to, f.format);
});

// Platform revenue by day. Uses the same definition as the admin analytics screen: for each approved engagement on a campaign task,
// advertiser value (the campaign's locked unit price) minus the reward paid to the earner. Refunds of delivered work, hand-made tasks
// and referral commissions are not included. This is an operating figure, not an accounting statement.
adminReportsRouter.get("/revenue", async (req, res) => {
  const f = base.parse(req.query);
  const range = reportRange(f.from, f.to);
  if ("error" in range) return failure(res, range.error, 422, "INVALID_RANGE");
  const rows = await prisma.$queryRaw<{ day: Date; n: bigint; value: bigint; rewards: bigint }[]>`
    SELECT date_trunc('day', s."reviewedAt") AS day, COUNT(*) AS n, COALESCE(SUM(c."unitPriceKobo"), 0) AS value, COALESCE(SUM(s."rewardKobo"), 0) AS rewards
    FROM "TaskSubmission" s JOIN "Task" t ON t.id = s."taskId" JOIN "Campaign" c ON c.id = t."campaignId"
    WHERE s."status" = 'APPROVED' AND s."reviewedAt" >= ${range.from} AND s."reviewedAt" < ${range.to}
    GROUP BY 1 ORDER BY 1`;
  const table = rows.map(r => ({ day: r.day, n: Number(r.n), value: Number(r.value), rewards: Number(r.rewards) }));
  const sum = table.reduce((a, r) => ({ n: a.n + r.n, value: a.value + r.value, rewards: a.rewards + r.rewards }), { n: 0, value: 0, rewards: 0 });
  return deliver(req, res, {
    name: "revenue", headers: ["Day (UTC)", "Approved engagements", "Advertiser value (NGN)", "Earner rewards (NGN)", "Platform margin (NGN)"],
    rows: [...table.map(r => [r.day.toISOString().slice(0, 10), r.n, koboToNaira(r.value), koboToNaira(r.rewards), koboToNaira(r.value - r.rewards)] as Cell[]), ["TOTAL", sum.n, koboToNaira(sum.value), koboToNaira(sum.rewards), koboToNaira(sum.value - sum.rewards)]],
    totals: { engagements: sum.n, advertiserValueKobo: sum.value, earnerRewardsKobo: sum.rewards, platformMarginKobo: sum.value - sum.rewards },
    note: "Delivered work only: advertiser value minus earner rewards. Excludes refunds of delivered work, hand-made tasks and referral commissions. An operating figure, not an accounting statement.",
  }, f.from, f.to, f.format);
});
