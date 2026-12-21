/** Typed calls to the Earner endpoints of the Boostora API. No business rules live here; the API enforces them. */
import { api, apiUpload } from "./api";
import type { ProofType } from "./earner-rules";

export type Paged<T> = { items: T[]; page: number; limit: number; total: number; pages: number };
const qs = (o: Record<string, string | number | boolean | undefined>) => o;

// ---- wallet
export type WalletSummary = { currency: "NGN"; ledgerBalanceKobo: number; reservedKobo: number; availableBalanceKobo: number; withdrawableBalanceKobo?: number; heldRecentDepositKobo?: number; nextDepositHoldReleaseAt?: string | null; pendingTaskRewardKobo: number; pendingTaskCount: number; pendingWithdrawalKobo: number; minWithdrawalKobo?: number };
export type WalletTransaction = { id: string; type: string; status: string; amountKobo: number; reference: string; description: string; createdAt: string };
export const getWalletSummary = (signal?: AbortSignal) => api<WalletSummary>("/api/wallet/summary", { signal });
export const getTransactions = (page: number, signal?: AbortSignal) => api<Paged<WalletTransaction>>("/api/wallet/transactions", { query: { page, limit: 20 }, signal });

// ---- bank accounts and withdrawals
export type BankAccount = { id: string; bankCode: string; bankName: string; accountName: string; accountNumberLast4: string; nameMatchStatus?: "MATCH" | "MISMATCH" | "ADMIN_OVERRIDE"; isDefault: boolean; verifiedAt?: string | null; createdAt: string };
export type BankDirectoryItem = { name: string; code: string; slug: string; country: string };
export const getBanks = (signal?: AbortSignal) => api<{ items: BankDirectoryItem[] }>("/api/financial/banks", { signal });
export const resolveBankAccount = (b: { bankCode: string; accountNumber: string }) => api<{ bankName: string; bankCode: string; accountName: string; accountNumberLast4: string; verified: boolean }>("/api/financial/bank-accounts/resolve", { method: "POST", body: b });
export const getBankAccounts = (signal?: AbortSignal) => api<{ items: BankAccount[] }>("/api/financial/bank-accounts", { signal });
export const addBankAccount = (b: { bankCode: string; accountNumber: string; isDefault?: boolean; currentPassword: string }) => api<BankAccount>("/api/financial/bank-accounts", { method: "POST", body: b });
export const verifySavedBank = (id: string) => api<BankAccount>(`/api/financial/bank-accounts/${id}/verify`, { method: "POST" });
export const setDefaultBank = (id: string) => api<null>(`/api/financial/bank-accounts/${id}/default`, { method: "PATCH" });
export const removeBank = (id: string) => api<null>(`/api/financial/bank-accounts/${id}`, { method: "DELETE" });

export type Withdrawal = { id: string; amountKobo: number; feeKobo: number; status: string; reference: string; adminNote: string | null; payoutState?: string; payoutFailureReason?: string | null; payoutSubmittedAt?: string | null; payoutVerifiedAt?: string | null; payoutAttemptCount?: number; providerReference?: string | null; payoutLastCheckedAt?: string | null; createdAt: string; reviewedAt: string | null; bankAccount: { bankName: string; accountName: string; accountNumberLast4: string } | null };
export const getWithdrawals = (signal?: AbortSignal) => api<{ items: Withdrawal[] }>("/api/financial/withdrawals", { signal });
export const requestWithdrawal = (body: { amountKobo: number; bankAccountId: string; currentPassword: string }, idempotencyKey: string) =>
  api<Withdrawal>("/api/financial/withdrawals", { method: "POST", body, headers: { "Idempotency-Key": idempotencyKey } });

// ---- tasks
export type MyTaskStatus = "NOT_STARTED" | "STARTED" | "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export type Task = {
  id: string; title: string; platform: string; engagementType: string; targetUrl: string; instructions: string; rewardKobo: number;
  requiredQuantity: number; takenCount: number; proofType: ProofType; status: string; expiresAt: string | null; createdAt: string;
  spotsLeft: number; proofRequirements: string; myStatus: MyTaskStatus;
};
export type TaskFilters = { q?: string; platform?: string; sort?: string; hideMine?: boolean; page?: number };
export const getTasks = (f: TaskFilters, signal?: AbortSignal) =>
  api<Paged<Task>>("/api/tasks", { query: qs({ q: f.q, platform: f.platform, sort: f.sort ?? "newest", hideMine: f.hideMine ? "true" : undefined, page: f.page ?? 1, limit: 15 }), signal });

export type SubmissionStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export type MySubmission = { id: string; status: SubmissionStatus; reviewReason: string | null; reviewCode?: string | null; blocksResubmission: boolean; rewardKobo: number; proofText: string | null; proofUrl: string | null; proofFileKey: string | null; createdAt: string; reviewedAt: string | null };
export type TaskDetail = Task & { attemptsLeft: number; canStart: boolean; cannotStartReason: string | null; myStart: { startedAt: string; earliestSubmitAt: string; expiresAt: string } | null; mySubmissions: MySubmission[] };
export const getTask = (id: string, signal?: AbortSignal) => api<TaskDetail>(`/api/tasks/${id}`, { signal });
export type StartedTask = { taskId: string; targetUrl: string; instructions: string; proofRequirements: string; startedAt: string; earliestSubmitAt: string; expiresAt: string };
export const startTask = (id: string) => api<StartedTask>(`/api/tasks/${id}/start`, { method: "POST" });
export const submitProof = (id: string, proof: { proofText?: string; proofUrl?: string; proofFileKey?: string }) => api<MySubmission>(`/api/tasks/${id}/submit`, { method: "POST", body: proof });
export const uploadScreenshot = (file: Blob, signal?: AbortSignal) => apiUpload<{ key: string; sizeBytes: number; mimeType: string; alreadyUploaded: boolean }>("/api/uploads", file, signal);

export type TaskSummary = { counts: Partial<Record<SubmissionStatus, number>>; approvedRewardKobo: number; pendingRewardKobo: number };
export const getTaskSummary = (signal?: AbortSignal) => api<TaskSummary>("/api/tasks/me/summary", { signal });
/** Day-by-day approved work for the signed-in earner (UTC days, oldest first, zero-filled by the API). Reward totals are the sum of approved submission rewards, not the wallet balance. */
export type DayPoint = { day: string; count: number; kobo: number };
export type EarnerActivity = { periodDays: number; since: string; timezoneNote: string; approved: DayPoint[]; submitted: DayPoint[]; totals: { approvedCount: number; approvedRewardKobo: number; submittedCount: number } };
export const getEarnerActivity = (days: number, signal?: AbortSignal) => api<EarnerActivity>("/api/tasks/me/activity", { query: { days }, signal });
export type HistoryItem = Omit<MySubmission, "reviewCode"> & { taskId: string; startedAt: string | null; updatedAt: string; task: { title: string; platform: string; engagementType: string; targetUrl: string } };
export const getHistory = (status: SubmissionStatus | undefined, page: number, signal?: AbortSignal) => api<Paged<HistoryItem>>("/api/tasks/me/submissions", { query: { status, page, limit: 15 }, signal });
export const cancelSubmission = (id: string) => api<unknown>(`/api/tasks/submissions/${id}/cancel`, { method: "POST" });

// ---- referrals
export type ReferralStats = {
  referralCode: string; referralLink: string; totalReferrals: number; earnerReferrals: number; advertiserReferrals: number; activeReferrals: number;
  commissions: { pending: { count: number; totalKobo: number }; paid: { count: number; totalKobo: number }; cancelled: { count: number; totalKobo: number } };
};
export const getReferralStats = (signal?: AbortSignal) => api<ReferralStats>("/api/referrals/me", { signal });
export type ReferralRow = { id: string; createdAt: string; referredUser: { username: string; accountType: string; status: string } };
export const getReferralHistory = (page: number, signal?: AbortSignal) => api<Paged<ReferralRow>>("/api/referrals/me/history", { query: { page, limit: 15 }, signal });
export type CommissionRow = { id: string; source: string; baseAmountKobo: number; rateBps: number; amountKobo: number; status: string; paidAt: string | null; createdAt: string; referral: { referredUser: { username: string; accountType: string } } };
export const getCommissions = (page: number, signal?: AbortSignal) => api<Paged<CommissionRow>>("/api/referrals/me/commissions", { query: { page, limit: 15 }, signal });

// ---- social accounts
export type SocialAccount = { id: string; platform: string; username: string; profileUrl: string | null; status: "PENDING" | "VERIFIED" | "REJECTED"; rejectionReason: string | null; submissionCount: number; createdAt: string; reviewedAt: string | null };
export const getSocialAccounts = (signal?: AbortSignal) => api<{ items: SocialAccount[] }>("/api/social-accounts", { signal });
export const getSocialEligibility = (signal?: AbortSignal) => api<{ verifiedAccountRequiredForTasks: boolean; verifiedPlatforms: string[] }>("/api/social-accounts/eligibility", { signal });
export const addSocialAccount = (b: { platform: string; username: string; profileUrl?: string }) => api<SocialAccount>("/api/social-accounts", { method: "POST", body: b });
export const editSocialAccount = (id: string, b: { username?: string; profileUrl?: string }) => api<SocialAccount>(`/api/social-accounts/${id}`, { method: "PATCH", body: b });
export const resubmitSocialAccount = (id: string) => api<SocialAccount>(`/api/social-accounts/${id}/resubmit`, { method: "POST" });
export const removeSocialAccount = (id: string) => api<null>(`/api/social-accounts/${id}`, { method: "DELETE" });
export const MAX_SOCIAL_SUBMISSIONS = 3; // mirrors the API: first submission plus two resubmissions

// ---- notifications and announcements
export type AppNotification = { id: string; title: string; message: string; category: string; entityType?: string | null; entityId?: string | null; readAt: string | null; createdAt: string };
export const getNotifications = (page: number, unreadOnly: boolean, signal?: AbortSignal) => api<Paged<AppNotification> & { unreadCount: number }>("/api/notifications", { query: { page, limit: 20, unread: unreadOnly ? "true" : undefined }, signal });
export const getUnreadCount = (signal?: AbortSignal) => api<{ unreadCount: number }>("/api/notifications/unread-count", { signal });
export const markRead = (id: string) => api<null>(`/api/notifications/${id}/read`, { method: "PATCH" });
export const markAllRead = () => api<{ updated: number }>("/api/notifications/read-all", { method: "POST" });
export type Announcement = { id: string; title: string; body: string; startsAt: string; expiresAt: string | null };
export const getAnnouncements = (signal?: AbortSignal) => api<{ items: Announcement[] }>("/api/announcements", { signal });

// ---- support
export type ContactInfo = { email?: string; whatsapp?: string; telegram?: string; hours?: string };
export const getContactInfo = (signal?: AbortSignal) => api<ContactInfo>("/api/support/contact", { auth: false, signal });
export type Faq = { id: string; question: string; answer: string; category: string };
export const getFaqs = (signal?: AbortSignal) => api<{ items: Faq[] }>("/api/support/faqs", { auth: false, signal });
export type TicketCategory = "ACCOUNT" | "TASKS" | "PAYMENTS" | "WITHDRAWALS" | "CAMPAIGNS" | "TECHNICAL" | "OTHER";
export type Ticket = { id: string; subject: string; category: TicketCategory; status: string; lastMessageAt: string; createdAt: string; closedAt: string | null; attachments?: { key: string; mimeType: string; sizeBytes: number; createdAt: string }[] };
export type TicketMessage = { id: string; isStaff: boolean; body: string; createdAt: string };
export const getTickets = (signal?: AbortSignal) => api<Paged<Ticket>>("/api/support/tickets", { query: { limit: 50 }, signal });
export const getTicket = (id: string, signal?: AbortSignal) => api<Ticket & { messages: TicketMessage[] }>(`/api/support/tickets/${id}`, { signal });
export const createTicket = (b: { subject: string; category: TicketCategory; message: string; attachmentKeys?: string[] }) => api<Ticket>("/api/support/tickets", { method: "POST", body: b });
export const replyToTicket = (id: string, message: string) => api<TicketMessage>(`/api/support/tickets/${id}/messages`, { method: "POST", body: { message } });
export const closeTicket = (id: string) => api<null>(`/api/support/tickets/${id}/close`, { method: "POST" });

// ---- security
export type LoginRecord = { id: string; createdAt: string; ipAddress: string | null; userAgent: string | null };
export const getLoginHistory = (signal?: AbortSignal) => api<{ items: LoginRecord[] }>("/api/auth/login-history", { signal });
export const changePassword = (currentPassword: string | undefined, newPassword: string) => api<null>("/api/auth/change-password", { method: "POST", body: { ...(currentPassword ? { currentPassword } : {}), newPassword } });

// Advertiser deposit intents, including pending and failed Korapay checkout attempts.
export type AdvertiserDepositIntent = { id: string; reference: string; expectedAmountKobo: number; currency: string; status: string; failureReason: string | null; createdAt: string; completedAt: string | null };
export const getAdvertiserDeposits = (signal?: AbortSignal) => api<{ items: AdvertiserDepositIntent[] }>("/api/financial/deposits", { signal });
