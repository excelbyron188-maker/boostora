import express, { Router } from "express";
import { createHash, randomBytes } from "crypto";
import { z } from "zod";
import { AccountType, TicketCategory, TicketStatus } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { env } from "../config/env";
import { authenticate, requireRole } from "../middleware/auth";
import { ticketListFilter } from "../lib/ticket-search";
import { success, failure } from "../lib/http";
import { audit } from "../services/audit";
import { notify } from "../services/notifications";
import { enqueueEmail } from "../services/email-outbox";
import { rateLimit, sharedRateLimitHit } from "../lib/rate-limit";
import { verifyCaptcha } from "../lib/captcha";
import { sanitiseContactName } from "../lib/abuse-rules";
import { detectImageType, EXT_FOR, MIME_FOR } from "../lib/task-rules";
import { getStorageProvider } from "../integrations/registry";

export const supportRouter = Router();
const members = [authenticate, requireRole(AccountType.EARNER, AccountType.ADVERTISER)] as const;
const adminOnly = [authenticate, requireRole(AccountType.ADMIN)] as const;
const MAX_OPEN_TICKETS = 5;
const MAX_MESSAGES_PER_TICKET = 200;
const paging = (q: Record<string, unknown>, max = 50) => { const page = Math.max(1, Number(q.page) || 1), limit = Math.min(max, Math.max(1, Number(q.limit) || 20)); return { page, limit, skip: (page - 1) * limit }; };

// ---------- Public: contact info, FAQ, contact form ----------
supportRouter.get("/contact", (_req, res) => {
  const entries = { email: env.SUPPORT_EMAIL, whatsapp: env.SUPPORT_WHATSAPP, telegram: env.SUPPORT_TELEGRAM, hours: env.SUPPORT_HOURS };
  return success(res, Object.fromEntries(Object.entries(entries).filter(([, v]) => v)));
});

supportRouter.get("/faqs", async (req, res) => {
  const category = typeof req.query.category === "string" ? req.query.category.toUpperCase() : undefined;
  const items = await prisma.faq.findMany({ where: { isPublished: true, ...(category ? { category } : {}) }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true, question: true, answer: true, category: true } });
  return success(res, { items });
});

const contactLimiter = rateLimit({ name: "contact", max: 5, windowMs: 60 * 60 * 1000 });
supportRouter.post("/contact-requests", contactLimiter, async (req, res) => {
  const raw = z.object({ name: z.string().min(2).max(160), email: z.string().trim().email().max(160).transform(v => v.toLowerCase()), message: z.string().trim().min(10).max(3000), captchaToken: z.string().optional() }).parse(req.body);
  if (!(await verifyCaptcha(raw.captchaToken, req.ip))) return failure(res, "Please complete the security check and try again.", 400, "CAPTCHA_FAILED");
  const emailHash = createHash("sha256").update(raw.email).digest("hex");
  const emailLimit = await sharedRateLimitHit(`contact-email:${emailHash}`, 2, 24 * 60 * 60 * 1000);
  if (!emailLimit.allowed) return failure(res, "Too many messages have been sent to this address. Please try again tomorrow.", 429, "RATE_LIMITED");
  const data = { name: sanitiseContactName(raw.name), email: raw.email, message: raw.message };
  if (data.name.length < 2) return failure(res, "Enter a valid name.", 400, "INVALID_NAME");
  await prisma.contactRequest.create({ data });
  const notifyAdmins = await sharedRateLimitHit("contact-admin-notification:hourly", 1, 60 * 60 * 1000);
  if (env.SUPPORT_EMAIL && notifyAdmins.allowed) await enqueueEmail({ to: env.SUPPORT_EMAIL, subject: "New Boostora contact requests", text: "New contact requests are waiting in the admin dashboard. Sign in to review them.", category: "SUPPORT" });
  if (notifyAdmins.allowed) {
    const admins = await prisma.user.findMany({ where: { accountType: AccountType.ADMIN, status: "ACTIVE" }, select: { id: true } });
    await Promise.all(admins.map(a => notify(prisma, { userId: a.id, category: "SUPPORT", title: "New contact requests", message: "New contact requests are waiting in the admin dashboard." })));
  }
  return success(res, null, "Thanks. Your message was received.", 201);
});

// ---------- Private support evidence uploads (PNG/JPEG/WebP, up to the configured upload limit) ----------
supportRouter.post("/attachments", ...members, rateLimit({ name: "support-upload", max: 15, windowMs: 60 * 60_000 }), express.raw({ type: ["image/png", "image/jpeg", "image/webp"], limit: env.MAX_UPLOAD_BYTES }), async (req, res) => {
  const bytes = req.body as unknown;
  if (!Buffer.isBuffer(bytes) || !bytes.length) return failure(res, "Send a PNG, JPEG or WebP image as the request body.", 415, "UNSUPPORTED_MEDIA_TYPE");
  const type = detectImageType(bytes);
  if (!type || MIME_FOR[type] !== req.headers["content-type"]?.split(";")[0].trim()) return failure(res, "The file must be a valid PNG, JPEG or WebP image.", 422, "INVALID_IMAGE");
  const userId = req.authUser!.id;
  const today = await prisma.uploadedFile.count({ where: { userId, createdAt: { gte: new Date(Date.now() - 86_400_000) } } });
  if (today >= 50) return failure(res, "Daily upload limit reached.", 429, "UPLOAD_LIMIT");
  const key = `${randomBytes(16).toString("hex")}.${EXT_FOR[type]}`; const storage = getStorageProvider();
  let ref: string | null;
  try { ({ ref } = await storage.put({ key, bytes, mimeType: MIME_FOR[type] })); }
  catch { return failure(res, "Evidence storage is temporarily unavailable.", 502, "STORAGE_UNAVAILABLE"); }
  try {
    const file = await prisma.uploadedFile.create({ data: { key, userId, sha256: createHash("sha256").update(bytes).digest("hex"), mimeType: MIME_FOR[type], sizeBytes: bytes.length, storage: storage.name, storageRef: ref, purpose: "SUPPORT" } });
    await audit({ actorId: userId, action: "SUPPORT_EVIDENCE_UPLOADED", entityType: "UploadedFile", entityId: file.id, ipAddress: req.ip, details: { sizeBytes: file.sizeBytes } });
    return success(res, { key: file.key, sizeBytes: file.sizeBytes, mimeType: file.mimeType }, "Evidence uploaded.", 201);
  } catch (error) { await storage.remove({ key, ref }).catch(() => undefined); throw error; }
});

// ---------- Member tickets ----------
const ticketSchema = z.object({ subject: z.string().trim().min(4).max(150), category: z.nativeEnum(TicketCategory).default("OTHER"), message: z.string().trim().min(10).max(4000), attachmentKeys: z.array(z.string().regex(/^[a-f0-9]{32}\.(png|jpg|webp)$/)).max(3).default([]) });
const messageSchema = z.object({ message: z.string().trim().min(1).max(4000) });

supportRouter.post("/tickets", ...members, async (req, res) => {
  const data = ticketSchema.parse(req.body);
  const userId = req.authUser!.id;
  const open = await prisma.supportTicket.count({ where: { userId, status: { notIn: ["RESOLVED", "CLOSED"] } } });
  if (open >= MAX_OPEN_TICKETS) return failure(res, `You can have up to ${MAX_OPEN_TICKETS} open tickets. Please wait for a reply or close one.`, 409, "TOO_MANY_OPEN_TICKETS");
  const [ticket, user] = await Promise.all([prisma.$transaction(async tx => {
    const files = data.attachmentKeys.length ? await tx.uploadedFile.findMany({ where: { key: { in: data.attachmentKeys }, userId, purpose: "SUPPORT", supportTicketId: null, deletedAt: null } }) : [];
    if (files.length !== data.attachmentKeys.length) throw Object.assign(new Error("One or more attachments are invalid, expired or already used."), { statusCode: 422, errorCode: "INVALID_ATTACHMENT" });
    const created = await tx.supportTicket.create({ data: { userId, subject: data.subject, category: data.category, messages: { create: { authorId: userId, isStaff: false, body: data.message } } } });
    if (files.length) { const attached = await tx.uploadedFile.updateMany({ where: { id: { in: files.map(f => f.id) }, supportTicketId: null }, data: { supportTicketId: created.id } }); if (attached.count !== files.length) throw Object.assign(new Error("An attachment was already used by another ticket. Please upload it again."), { statusCode: 409, errorCode: "ATTACHMENT_ALREADY_USED" }); }
    return tx.supportTicket.findUniqueOrThrow({ where: { id: created.id }, include: { messages: true, attachments: { select: { key: true, mimeType: true, sizeBytes: true, createdAt: true } } } });
  }), prisma.user.findUnique({ where: { id: userId }, select: { email: true, firstName: true } })]);
  if (user?.email) await enqueueEmail({ to: user.email, subject: `Boostora support received: ${data.subject}`, text: `Hi ${user.firstName}, we received your support ticket. You can follow the conversation from Support in your Boostora account.`, category: "SUPPORT" });
  if (env.SUPPORT_EMAIL) await enqueueEmail({ to: env.SUPPORT_EMAIL, subject: `New Boostora support ticket: ${data.subject}`, text: `A new ${data.category} ticket was submitted by user ${userId}. Sign in to the admin dashboard to review it.`, category: "SUPPORT" });
  const admins = await prisma.user.findMany({ where: { accountType: AccountType.ADMIN, status: "ACTIVE" }, select: { id: true } });
  await Promise.all(admins.map(a => notify(prisma, { userId: a.id, category: "SUPPORT", title: "New support ticket", message: `${data.subject} was opened by ${userId}.`, entityType: "SupportTicket", entityId: ticket.id })));
  return success(res, ticket, "Support ticket created.", 201);
});

supportRouter.get("/tickets", ...members, async (req, res) => {
  const { page, limit, skip } = paging(req.query);
  const status = z.nativeEnum(TicketStatus).safeParse(req.query.status);
  const where = { userId: req.authUser!.id, ...(status.success ? { status: status.data } : {}) };
  const [items, total] = await Promise.all([
    prisma.supportTicket.findMany({ where, skip, take: limit, orderBy: { lastMessageAt: "desc" } }),
    prisma.supportTicket.count({ where }),
  ]);
  return success(res, { items, page, limit, total, pages: Math.ceil(total / limit) });
});

supportRouter.get("/tickets/:id", ...members, async (req, res) => {
  const ticket = await prisma.supportTicket.findFirst({ where: { id: req.params.id, userId: req.authUser!.id }, include: { messages: { orderBy: { createdAt: "asc" }, select: { id: true, isStaff: true, body: true, createdAt: true } }, attachments: { select: { key: true, mimeType: true, sizeBytes: true, createdAt: true } } } });
  if (!ticket) return failure(res, "Ticket not found.", 404, "TICKET_NOT_FOUND");
  return success(res, ticket);
});

supportRouter.post("/tickets/:id/messages", ...members, async (req, res) => {
  const { message } = messageSchema.parse(req.body);
  const userId = req.authUser!.id;
  const ticket = await prisma.supportTicket.findFirst({ where: { id: req.params.id, userId } });
  if (!ticket) return failure(res, "Ticket not found.", 404, "TICKET_NOT_FOUND");
  if (ticket.status === "CLOSED") return failure(res, "This ticket is closed. Please open a new one.", 409, "TICKET_CLOSED");
  if ((await prisma.ticketMessage.count({ where: { ticketId: ticket.id } })) >= MAX_MESSAGES_PER_TICKET) return failure(res, "This ticket has reached its message limit. Please open a new one.", 409, "TICKET_FULL");
  const created = await prisma.$transaction(async tx => {
    const m = await tx.ticketMessage.create({ data: { ticketId: ticket.id, authorId: userId, isStaff: false, body: message } });
    await tx.supportTicket.update({ where: { id: ticket.id }, data: { status: "OPEN", lastMessageAt: new Date() } });
    return m;
  });
  if (env.SUPPORT_EMAIL) await enqueueEmail({ to: env.SUPPORT_EMAIL, subject: `Customer replied: ${ticket.subject}`, text: `A customer replied to support ticket ${ticket.id}. Sign in to the admin dashboard to respond.`, category: "SUPPORT" });
  return success(res, created, "Reply sent.", 201);
});

supportRouter.post("/tickets/:id/close", ...members, async (req, res) => {
  const result = await prisma.supportTicket.updateMany({ where: { id: req.params.id, userId: req.authUser!.id, status: { not: "CLOSED" } }, data: { status: "CLOSED", closedAt: new Date() } });
  if (result.count === 0) return failure(res, "Ticket not found or already closed.", 404, "TICKET_NOT_FOUND");
  return success(res, null, "Ticket closed.");
});

// ---------- Admin: tickets ----------
supportRouter.get("/admin/assignees", ...adminOnly, async (_req, res) => {
  const items = await prisma.user.findMany({ where: { accountType: AccountType.ADMIN, status: "ACTIVE" }, select: { id: true, username: true, email: true }, orderBy: { username: "asc" } });
  return success(res, { items });
});

supportRouter.get("/admin/tickets", ...adminOnly, async (req, res) => {
  const { page, limit, skip } = paging(req.query, 100);
  const filter = ticketListFilter(req.query);
  if (!filter.ok) return failure(res, "Invalid ticket status or search.", 400, "INVALID_STATUS");
  const { where, q } = filter;
  const [items, total] = await Promise.all([
    prisma.supportTicket.findMany({ where, skip, take: limit, orderBy: { lastMessageAt: "asc" }, include: { user: { select: { id: true, username: true, accountType: true } }, assignedTo: { select: { id: true, username: true } }, _count: { select: { messages: true } } } }),
    prisma.supportTicket.count({ where }),
  ]);
  return success(res, { items, page, limit, total, pages: Math.ceil(total / limit), ...(q ? { q } : {}) }); // q is echoed so the screen knows the search was applied
});

supportRouter.get("/admin/tickets/:id", ...adminOnly, async (req, res) => {
  const ticket = await prisma.supportTicket.findUnique({ where: { id: req.params.id }, include: { user: { select: { id: true, username: true, email: true, accountType: true } }, assignedTo: { select: { id: true, username: true, email: true } }, attachments: { select: { key: true, mimeType: true, sizeBytes: true, createdAt: true } }, messages: { orderBy: { createdAt: "asc" } } } });
  if (!ticket) return failure(res, "Ticket not found.", 404, "TICKET_NOT_FOUND");
  return success(res, ticket);
});

supportRouter.patch("/admin/tickets/:id/assignee", ...adminOnly, async (req, res) => {
  const { assigneeId } = z.object({ assigneeId: z.string().cuid().nullable() }).parse(req.body);
  if (assigneeId) {
    const admin = await prisma.user.findFirst({ where: { id: assigneeId, accountType: AccountType.ADMIN, status: "ACTIVE" }, select: { id: true } });
    if (!admin) return failure(res, "Active administrator not found.", 404, "ADMIN_NOT_FOUND");
  }
  const existing = await prisma.supportTicket.findUnique({ where: { id: req.params.id }, select: { id: true } });
  if (!existing) return failure(res, "Ticket not found.", 404, "TICKET_NOT_FOUND");
  const ticket = await prisma.supportTicket.update({ where: { id: existing.id }, data: { assignedToId: assigneeId }, include: { assignedTo: { select: { id: true, username: true, email: true } } } });
  await audit({ actorId: req.authUser!.id, action: "TICKET_ASSIGNED", entityType: "SupportTicket", entityId: ticket.id, ipAddress: req.ip, details: { assigneeId } });
  return success(res, ticket, assigneeId ? "Ticket assigned." : "Ticket unassigned.");
});

supportRouter.post("/admin/tickets/:id/messages", ...adminOnly, async (req, res) => {
  const { message } = messageSchema.parse(req.body);
  const ticket = await prisma.supportTicket.findUnique({ where: { id: req.params.id } });
  if (!ticket) return failure(res, "Ticket not found.", 404, "TICKET_NOT_FOUND");
  if (ticket.status === "CLOSED") return failure(res, "This ticket is closed.", 409, "TICKET_CLOSED");
  const created = await prisma.$transaction(async tx => {
    const m = await tx.ticketMessage.create({ data: { ticketId: ticket.id, authorId: req.authUser!.id, isStaff: true, body: message } });
    await tx.supportTicket.update({ where: { id: ticket.id }, data: { status: "AWAITING_USER", lastMessageAt: new Date() } });
    await notify(tx, { userId: ticket.userId, category: "SUPPORT", title: "Support replied to your ticket", message: `There is a new reply on “${ticket.subject}”.`, entityType: "SupportTicket", entityId: ticket.id });
    return m;
  });
  await audit({ actorId: req.authUser!.id, action: "TICKET_REPLIED", entityType: "SupportTicket", entityId: ticket.id, ipAddress: req.ip });
  return success(res, created, "Reply sent.", 201);
});

supportRouter.patch("/admin/tickets/:id/status", ...adminOnly, async (req, res) => {
  const { status } = z.object({ status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED", "CLOSED"]) }).parse(req.body);
  const ticket = await prisma.supportTicket.findUnique({ where: { id: req.params.id } });
  if (!ticket) return failure(res, "Ticket not found.", 404, "TICKET_NOT_FOUND");
  const updated = await prisma.$transaction(async tx => {
    const u = await tx.supportTicket.update({ where: { id: ticket.id }, data: { status, closedAt: status === "CLOSED" ? new Date() : null } });
    if (status === "RESOLVED" || status === "CLOSED") await notify(tx, { userId: ticket.userId, category: "SUPPORT", title: `Ticket ${status.toLowerCase()}`, message: `Your ticket “${ticket.subject}” was marked ${status.toLowerCase()}.`, entityType: "SupportTicket", entityId: ticket.id });
    return u;
  });
  await audit({ actorId: req.authUser!.id, action: "TICKET_STATUS_CHANGED", entityType: "SupportTicket", entityId: ticket.id, ipAddress: req.ip, details: { from: ticket.status, to: status } });
  return success(res, updated);
});

// ---------- Admin: contact-form requests ----------
supportRouter.get("/admin/contact-requests", ...adminOnly, async (req, res) => {
  const { page, limit, skip } = paging(req.query, 100);
  const status = req.query.status === "HANDLED" ? "HANDLED" : "NEW";
  const [items, total] = await Promise.all([
    prisma.contactRequest.findMany({ where: { status }, skip, take: limit, orderBy: { createdAt: "asc" } }),
    prisma.contactRequest.count({ where: { status } }),
  ]);
  return success(res, { items, page, limit, total, pages: Math.ceil(total / limit) });
});

supportRouter.patch("/admin/contact-requests/:id/handled", ...adminOnly, async (req, res) => {
  const result = await prisma.contactRequest.updateMany({ where: { id: req.params.id, status: "NEW" }, data: { status: "HANDLED", handledById: req.authUser!.id, handledAt: new Date() } });
  if (result.count === 0) return failure(res, "Request not found or already handled.", 404, "REQUEST_NOT_FOUND");
  return success(res, null, "Marked as handled.");
});

// ---------- Admin: FAQ management ----------
const faqSchema = z.object({ question: z.string().trim().min(5).max(300), answer: z.string().trim().min(5).max(4000), category: z.string().trim().min(2).max(40).transform(v => v.toUpperCase()).default("GENERAL"), sortOrder: z.number().int().min(0).max(10000).default(0), isPublished: z.boolean().default(true) });

supportRouter.get("/admin/faqs", ...adminOnly, async (_req, res) => success(res, { items: await prisma.faq.findMany({ orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }) }));

supportRouter.post("/admin/faqs", ...adminOnly, async (req, res) => {
  const faq = await prisma.faq.create({ data: faqSchema.parse(req.body) });
  await audit({ actorId: req.authUser!.id, action: "FAQ_CREATED", entityType: "Faq", entityId: faq.id, ipAddress: req.ip });
  return success(res, faq, "FAQ created.", 201);
});

supportRouter.patch("/admin/faqs/:id", ...adminOnly, async (req, res) => {
  const data = faqSchema.partial().parse(req.body);
  const existing = await prisma.faq.findUnique({ where: { id: req.params.id } });
  if (!existing) return failure(res, "FAQ not found.", 404, "FAQ_NOT_FOUND");
  const faq = await prisma.faq.update({ where: { id: existing.id }, data });
  await audit({ actorId: req.authUser!.id, action: "FAQ_UPDATED", entityType: "Faq", entityId: faq.id, ipAddress: req.ip });
  return success(res, faq);
});

supportRouter.delete("/admin/faqs/:id", ...adminOnly, async (req, res) => {
  const result = await prisma.faq.deleteMany({ where: { id: req.params.id } });
  if (result.count === 0) return failure(res, "FAQ not found.", 404, "FAQ_NOT_FOUND");
  await audit({ actorId: req.authUser!.id, action: "FAQ_DELETED", entityType: "Faq", entityId: req.params.id, ipAddress: req.ip });
  return success(res, null, "FAQ deleted.");
});
