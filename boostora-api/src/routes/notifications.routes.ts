import { Router } from "express";
import { z } from "zod";
import { AccountType, AnnouncementAudience, Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { authenticate, requireRole } from "../middleware/auth";
import { success, failure } from "../lib/http";
import { audit } from "../services/audit";

export const notificationsRouter = Router();
export const announcementsRouter = Router();

// ---------- In-app notifications (any signed-in user, own records only) ----------
notificationsRouter.get("/", authenticate, async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1), limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
  const where: Prisma.NotificationWhereInput = { userId: req.authUser!.id, ...(req.query.unread === "true" ? { readAt: null } : {}), ...(typeof req.query.category === "string" ? { category: req.query.category.toUpperCase() } : {}) };
  const [items, total, unread] = await Promise.all([
    prisma.notification.findMany({ where, skip: (page - 1) * limit, take: limit, orderBy: { createdAt: "desc" } }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId: req.authUser!.id, readAt: null } }),
  ]);
  return success(res, { items, page, limit, total, pages: Math.ceil(total / limit), unreadCount: unread });
});

notificationsRouter.get("/unread-count", authenticate, async (req, res) => {
  return success(res, { unreadCount: await prisma.notification.count({ where: { userId: req.authUser!.id, readAt: null } }) });
});

// Declared before "/:id/read" so "read-all" is not treated as an id.
notificationsRouter.post("/read-all", authenticate, async (req, res) => {
  const result = await prisma.notification.updateMany({ where: { userId: req.authUser!.id, readAt: null }, data: { readAt: new Date() } });
  return success(res, { updated: result.count }, "All notifications marked as read.");
});

notificationsRouter.patch("/:id/read", authenticate, async (req, res) => {
  const owned = await prisma.notification.findFirst({ where: { id: req.params.id, userId: req.authUser!.id }, select: { id: true } });
  if (!owned) return failure(res, "Notification not found.", 404, "NOTIFICATION_NOT_FOUND");
  await prisma.notification.updateMany({ where: { id: owned.id, readAt: null }, data: { readAt: new Date() } });
  return success(res, null, "Marked as read.");
});

// ---------- Notification preferences ----------
notificationsRouter.get("/preferences", authenticate, async (req, res) => {
  const preferences = await prisma.notificationPreference.upsert({ where: { userId: req.authUser!.id }, create: { userId: req.authUser!.id }, update: {} });
  return success(res, preferences);
});
notificationsRouter.put("/preferences", authenticate, async (req, res) => {
  const data = z.object({ inAppEnabled: z.boolean().optional(), emailEnabled: z.boolean().optional(), securityEmail: z.boolean().optional(), walletEmail: z.boolean().optional(), campaignEmail: z.boolean().optional(), supportEmail: z.boolean().optional(), taskEmail: z.boolean().optional() }).strict().refine(v => Object.keys(v).length > 0).parse(req.body);
  const preferences = await prisma.notificationPreference.upsert({ where: { userId: req.authUser!.id }, create: { userId: req.authUser!.id, ...data }, update: data });
  await audit({ actorId: req.authUser!.id, action: "NOTIFICATION_PREFERENCES_UPDATED", entityType: "NotificationPreference", entityId: preferences.id, ipAddress: req.ip, details: data });
  return success(res, preferences, "Notification preferences saved.");
});

// ---------- Platform announcements ----------
const announcementSchema = z.object({
  title: z.string().trim().min(3).max(150),
  body: z.string().trim().min(3).max(3000),
  audience: z.nativeEnum(AnnouncementAudience).default("ALL"),
  startsAt: z.coerce.date().optional(),
  expiresAt: z.coerce.date().optional(),
}).refine(v => !v.expiresAt || !v.startsAt || v.expiresAt > v.startsAt, { message: "Expiry must be after the start time." });

// Admin routes first so "/admin" is not captured by anything generic.
announcementsRouter.get("/admin", authenticate, requireRole(AccountType.ADMIN), async (_req, res) => {
  return success(res, { items: await prisma.announcement.findMany({ orderBy: { createdAt: "desc" }, take: 100 }) });
});

announcementsRouter.post("/admin", authenticate, requireRole(AccountType.ADMIN), async (req, res) => {
  const data = announcementSchema.parse(req.body);
  const created = await prisma.announcement.create({ data: { ...data, createdById: req.authUser!.id } });
  await audit({ actorId: req.authUser!.id, action: "ANNOUNCEMENT_CREATED", entityType: "Announcement", entityId: created.id, ipAddress: req.ip });
  return success(res, created, "Announcement created.", 201);
});

announcementsRouter.patch("/admin/:id", authenticate, requireRole(AccountType.ADMIN), async (req, res) => {
  const data = z.object({ isActive: z.boolean().optional(), title: z.string().trim().min(3).max(150).optional(), body: z.string().trim().min(3).max(3000).optional(), expiresAt: z.coerce.date().nullable().optional() }).parse(req.body);
  const existing = await prisma.announcement.findUnique({ where: { id: req.params.id } });
  if (!existing) return failure(res, "Announcement not found.", 404, "ANNOUNCEMENT_NOT_FOUND");
  const updated = await prisma.announcement.update({ where: { id: existing.id }, data });
  await audit({ actorId: req.authUser!.id, action: "ANNOUNCEMENT_UPDATED", entityType: "Announcement", entityId: existing.id, ipAddress: req.ip });
  return success(res, updated);
});

// Signed-in users see active announcements for their account type.
announcementsRouter.get("/", authenticate, async (req, res) => {
  const now = new Date();
  const type = req.authUser!.accountType;
  const audiences: AnnouncementAudience[] = type === "EARNER" ? ["ALL", "EARNERS"] : type === "ADVERTISER" ? ["ALL", "ADVERTISERS"] : ["ALL", "EARNERS", "ADVERTISERS"];
  const items = await prisma.announcement.findMany({
    where: { isActive: true, startsAt: { lte: now }, audience: { in: audiences }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    orderBy: { startsAt: "desc" }, take: 20, select: { id: true, title: true, body: true, startsAt: true, expiresAt: true },
  });
  return success(res, { items });
});
