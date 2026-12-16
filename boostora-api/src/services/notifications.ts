import { Prisma, PrismaClient } from "@prisma/client";
import { enqueueEmail } from "./email-outbox";
import { env } from "../config/env";

type Db = PrismaClient | Prisma.TransactionClient;
export const NOTIFICATION_CATEGORIES = ["TASK", "WALLET", "WITHDRAWAL", "CAMPAIGN", "REFERRAL", "ACCOUNT", "SECURITY", "SUPPORT", "SYSTEM"] as const;
export type NotificationCategory = typeof NOTIFICATION_CATEGORIES[number];
export const NOTIFICATION_ENTITY_TYPES = ["Campaign", "SupportTicket"] as const;
export type NotificationEntityType = typeof NOTIFICATION_ENTITY_TYPES[number];

/** Persists in-app notifications and preference-aware email jobs in the same DB transaction. */
export async function notify(db: Db, input: { userId: string; category: NotificationCategory; title: string; message: string; entityType?: NotificationEntityType; entityId?: string }) {
  const [user, preference] = await Promise.all([
    db.user.findUnique({ where: { id: input.userId }, select: { email: true } }),
    db.notificationPreference.findUnique({ where: { userId: input.userId } }),
  ]);
  const prefs = preference ?? { inAppEnabled: true, emailEnabled: true, securityEmail: true, walletEmail: true, campaignEmail: true, supportEmail: true, taskEmail: true };
  const result = prefs.inAppEnabled ? await db.notification.create({ data: input }) : null;
  const categoryEnabled = input.category === "SECURITY" || input.category === "ACCOUNT" ? prefs.securityEmail
    : input.category === "WALLET" || input.category === "WITHDRAWAL" ? prefs.walletEmail
    : input.category === "CAMPAIGN" ? prefs.campaignEmail
    : input.category === "SUPPORT" ? prefs.supportEmail
    : input.category === "TASK" ? prefs.taskEmail : true;
  if (user?.email && prefs.emailEnabled && categoryEnabled) {
    await db.emailOutbox.create({ data: { recipient: user.email, subject: `Boostora: ${input.title}`, textBody: `${input.message}\n\nSign in to Boostora to view the details.`, category: input.category, maxAttempts: 5 } });
  }
  return result;
}

/** Notify every active administrator and optionally send one owner/support email through the outbox. */
export async function notifyActiveAdmins(db: Db, input: { title: string; message: string; excludeUserId?: string }) {
  const admins = await db.user.findMany({ where: { accountType: "ADMIN", status: "ACTIVE", ...(input.excludeUserId ? { id: { not: input.excludeUserId } } : {}) }, select: { id: true } });
  for (const admin of admins) {
    try { await notify(db, { userId: admin.id, category: "SECURITY", title: input.title, message: input.message }); }
    catch (error) { console.error("Admin notification enqueue failed", error instanceof Error ? error.message : "unknown error"); }
  }
  if (env.SUPPORT_EMAIL.trim()) {
    try { await db.emailOutbox.create({ data: { recipient: env.SUPPORT_EMAIL.trim(), subject: `Boostora security alert: ${input.title}`, textBody: input.message, category: "SECURITY", maxAttempts: 5 } }); }
    catch (error) { console.error("Support security email enqueue failed", error instanceof Error ? error.message : "unknown error"); }
  }
}
