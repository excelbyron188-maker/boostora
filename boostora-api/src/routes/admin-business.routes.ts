import { Router } from "express";
import { z } from "zod";
import { AccountType, SubmissionStatus, TaskStatus } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { authenticate, requireRole } from "../middleware/auth";
import { success, failure } from "../lib/http";
import { audit } from "../services/audit";
import { PROOF_TYPES } from "../lib/task-rules";
import { REVIEW_CODES } from "../lib/fraud-rules";
import { reviewSubmission } from "../services/submission-review";

export const adminBusinessRouter = Router();
adminBusinessRouter.use(authenticate, requireRole(AccountType.ADMIN));

const taskSchema = z.object({
  title: z.string().trim().min(4).max(120),
  platform: z.enum(["INSTAGRAM", "FACEBOOK", "TIKTOK", "YOUTUBE", "X", "MUSIC", "OTHER"]),
  engagementType: z.string().trim().min(2).max(60),
  targetUrl: z.string().url(),
  instructions: z.string().trim().min(10).max(3000),
  rewardKobo: z.number().int().min(1).max(100000000),
  requiredQuantity: z.number().int().min(1).max(100000),
  proofType: z.enum(PROOF_TYPES).optional(), // what the earner must send: SCREENSHOT, USERNAME, LINK, SCREENSHOT_OR_USERNAME (default) or ANY
  expiresAt: z.coerce.date().refine(d => d.getTime() > Date.now(), "Expiry must be in the future.").optional(),
});

adminBusinessRouter.post("/tasks", async (req, res) => {
  const task = await prisma.task.create({ data: taskSchema.parse(req.body) });
  await audit({ actorId: req.authUser!.id, action: "ADMIN_TASK_CREATED", entityType: "Task", entityId: task.id, ipAddress: req.ip });
  return success(res, task, "Task created.", 201);
});

adminBusinessRouter.get("/submissions", async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1), limit = Math.min(50, Math.max(1, Number(req.query.limit) || 25));
  const status = z.nativeEnum(SubmissionStatus).safeParse(req.query.status);
  const where = status.success ? { status: status.data } : {};
  const [items, total] = await Promise.all([
    prisma.taskSubmission.findMany({ where, include: { task: true, user: { select: { id: true, username: true, email: true } } }, skip: (page - 1) * limit, take: limit, orderBy: { createdAt: "asc" } }),
    prisma.taskSubmission.count({ where }),
  ]);
  return success(res, { items, page, limit, total, pages: Math.ceil(total / limit) });
});

// Kept from Stage 7. The full review queue is under /api/admin/review (Stage 14); both use the same service.
adminBusinessRouter.patch("/submissions/:id/review", async (req, res) => {
  const data = z.object({
    decision: z.enum(["APPROVE", "REJECT"]), reason: z.string().trim().max(1000).optional(),
    reasonCode: z.enum(REVIEW_CODES).optional(), blockResubmission: z.boolean().optional(), acknowledgeFlags: z.boolean().optional(),
  }).parse(req.body);
  const result = await reviewSubmission({ submissionId: req.params.id, adminId: req.authUser!.id, ...data, reasonCode: data.reasonCode ?? (data.decision === "REJECT" ? "OTHER" : undefined), ip: req.ip });
  return success(res, result, data.decision === "APPROVE" ? "Submission approved." : "Submission rejected.");
});

adminBusinessRouter.patch("/tasks/:id/status", async (req, res) => {
  const status = z.nativeEnum(TaskStatus).parse(req.body?.status);
  const existing = await prisma.task.findUnique({ where: { id: req.params.id } });
  if (!existing) return failure(res, "Task not found.", 404, "TASK_NOT_FOUND");
  if (existing.campaignId) return failure(res, "This task belongs to an advertiser campaign. Change it by pausing or stopping the campaign.", 409, "TASK_MANAGED_BY_CAMPAIGN");
  const task = await prisma.task.update({ where: { id: existing.id }, data: { status } });
  await audit({ actorId: req.authUser!.id, action: "ADMIN_TASK_STATUS_UPDATED", entityType: "Task", entityId: task.id, ipAddress: req.ip, details: { status } });
  return success(res, task);
});
