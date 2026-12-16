/** Typed calls to the Admin endpoints. The API checks that the signed-in account is an administrator on every request; nothing is decided here. */
import { api, apiDownload } from "./api";
import type { Paged } from "./earner-api";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type R = Record<string, any>;
type Q = Record<string, string | number | boolean | null | undefined>;
const get = <T,>(path: string, query?: Q, signal?: AbortSignal) => api<T>(path, { query, signal });
const send = <T,>(method: "POST" | "PATCH" | "DELETE", path: string, body?: unknown) => api<T>(path, { method, body });
const A = "/api/admin";

// overview + analytics
export const getOverview = (s?: AbortSignal) => get<R>(`${A}/overview`, undefined, s);
export const getAnalytics = (days: number, s?: AbortSignal) => get<R>(`${A}/analytics/overview`, { days }, s);
export const getFinancialSummary = (s?: AbortSignal) => get<R>("/api/financial/admin/financial-summary", undefined, s);

// users
export const getUsers = (q: Q, s?: AbortSignal) => get<Paged<R>>(`${A}/users`, { ...q, limit: 20 }, s);
export const getUser = (id: string, s?: AbortSignal) => get<R>(`${A}/users/${id}`, undefined, s);
export const changeUserStatus = (id: string, action: string, reason?: string) => send<R>("POST", `${A}/users/${id}/status`, { action, reason: reason || undefined });
export const restrictEarner = (id: string, reason: string) => send<R>("POST", `${A}/review/users/${id}/restrict`, { reason });
export const unrestrictEarner = (id: string, note: string) => send<R>("POST", `${A}/review/users/${id}/unrestrict`, { note });
export const getAdvertisers = (q: Q, s?: AbortSignal) => get<Paged<R>>(`${A}/advertisers`, { ...q, limit: 20 }, s);

// social accounts
export const getSocialAccounts = (status: string, page: number, s?: AbortSignal) => get<Paged<R>>("/api/social-accounts/admin", { status, page, limit: 20 }, s);
export const reviewSocialAccount = (id: string, decision: "VERIFY" | "REJECT", reason?: string) => send<R>("PATCH", `/api/social-accounts/admin/${id}/review`, { decision, reason: reason || undefined });

// task review + fraud
export const getReviewQueue = (q: Q, s?: AbortSignal) => get<Paged<R> & { stats: { pendingTotal: number; pendingFlagged: number } }>(`${A}/review/queue`, { ...q, limit: 20 }, s);
export const getSubmission = (id: string, s?: AbortSignal) => get<R>(`${A}/review/submissions/${id}`, undefined, s);
export type Decision = { decision: "APPROVE" | "REJECT"; reason?: string; reasonCode?: string; blockResubmission?: boolean; acknowledgeFlags?: boolean };
export const decideSubmission = (id: string, b: Decision) => send<R>("POST", `${A}/review/submissions/${id}/decision`, b);
export const getFlags = (q: Q, s?: AbortSignal) => get<Paged<R>>(`${A}/review/flags`, { ...q, limit: 20 }, s);
export const resolveFlag = (id: string, action: "CONFIRM" | "DISMISS", note?: string) => send<R>("PATCH", `${A}/review/flags/${id}`, { action, note: note || undefined });
export const getMonitorSummary = (s?: AbortSignal) => get<R>(`${A}/review/monitor/summary`, undefined, s);
export const getDuplicates = (kind: string, s?: AbortSignal) => get<R>(`${A}/review/monitor/duplicates`, { kind }, s);
export const getUserRisk = (id: string, s?: AbortSignal) => get<R>(`${A}/review/users/${id}/risk`, undefined, s);

// tasks
export const getTasks = (q: Q, s?: AbortSignal) => get<Paged<R>>(`${A}/tasks`, { ...q, limit: 20 }, s);
export const getTask = (id: string, s?: AbortSignal) => get<R>(`${A}/tasks/${id}`, undefined, s);
export const editTask = (id: string, b: R) => send<R>("PATCH", `${A}/tasks/${id}`, b);
export const setTaskStatus = (id: string, status: string) => send<R>("PATCH", `${A}/business/tasks/${id}/status`, { status });
export const createTask = (b: R) => send<R>("POST", `${A}/business/tasks`, b);

// campaigns + refunds
export const getAdminCampaigns = (q: Q, s?: AbortSignal) => get<Paged<R>>(`${A}/campaigns`, { ...q, limit: 20 }, s);
export const getAdminCampaign = (id: string, s?: AbortSignal) => get<R>(`${A}/campaigns/${id}`, undefined, s);
export const approveCampaign = (id: string, note?: string) => send<R>("POST", `${A}/campaigns/${id}/approve`, { note: note || undefined });
export const rejectCampaign = (id: string, reason: string) => send<R>("POST", `${A}/campaigns/${id}/reject`, { reason });
export const adminCampaignAction = (id: string, action: string, reason: string) => send<R>("PATCH", `${A}/campaigns/${id}/status`, { action, reason });
export const getBudgetSummary = (s?: AbortSignal) => get<R>(`${A}/campaigns/budget-summary`, undefined, s);
export const getRefundQueue = (status: string, page: number, s?: AbortSignal) => get<Paged<R>>(`${A}/refund-requests`, { status, page, limit: 20 }, s);
export const decideRefund = (id: string, decision: "APPROVE" | "REJECT", reason?: string) => send<R>("POST", `${A}/refund-requests/${id}/decision`, { decision, reason: reason || undefined });

// money
export const getPayoutBalance = (s?: AbortSignal) => get<{ currency: string; availableBalanceKobo: number }>("/api/financial/admin/payouts/balance", undefined, s);
export const getWithdrawals = (status: string, s?: AbortSignal, q?: string) => get<{ items: R[] }>("/api/financial/admin/withdrawals", { status, q }, s);
export const actOnWithdrawal = (id: string, action: string, adminNote: string | undefined, currentPassword: string) => send<R>("PATCH", `/api/financial/admin/withdrawals/${id}`, { action, adminNote: adminNote || undefined, currentPassword });
export const getBankDetails = (id: string) => get<R>(`/api/financial/admin/withdrawals/${id}/bank-details`);
export const overrideBankNameMatch = (id: string, note: string) => send<R>("POST", `/api/financial/admin/bank-accounts/${id}/name-match-override`, { note });
export const initiateWithdrawalPayout = (id: string, currentPassword: string) => send<R>("POST", `/api/financial/admin/withdrawals/${id}/payout`, { currentPassword });
export const reconcileWithdrawalPayout = (id: string) => send<R>("POST", `/api/financial/admin/withdrawals/${id}/reconcile`);
export const markWithdrawalNotSent = (id: string, note: string, currentPassword: string) => send<R>("POST", `/api/financial/admin/withdrawals/${id}/mark-not-sent`, { note, currentPassword });
export const recordManualDeposit = (b: { userId: string; amountKobo: number; externalReference: string; note: string; currentPassword: string }) => send<R>("POST", "/api/financial/admin/manual-deposits", b);
export const getPendingManualDeposits = (s?: AbortSignal) => get<{ items: R[] }>("/api/financial/admin/manual-deposits", undefined, s);
export const decideManualDeposit = (id: string, decision: "APPROVE" | "REJECT", note: string, currentPassword: string) => send<R>("POST", `/api/financial/admin/manual-deposits/${id}/decision`, { decision, note, currentPassword });
export const getAdminTransactions = (q: Q, s?: AbortSignal) => get<Paged<R> & { totalAmountKobo: number }>(`${A}/transactions`, { ...q, limit: 25 }, s);
export const getCommissions = (status: string, page: number, s?: AbortSignal) => get<Paged<R>>("/api/referrals/admin/commissions", { status, page, limit: 20 }, s);
export const actOnCommission = (id: string, action: "PAY" | "CANCEL", note: string | undefined, currentPassword: string) => send<R>("PATCH", `/api/referrals/admin/commissions/${id}`, { action, note: note || undefined, currentPassword });

// support + content
export const getTickets = (status: string, page: number, s?: AbortSignal, q?: string) => get<Paged<R> & { q?: string }>("/api/support/admin/tickets", { status, page, limit: 20, q }, s);
export const getTicket = (id: string, s?: AbortSignal) => get<R>(`/api/support/admin/tickets/${id}`, undefined, s);
export const getTicketAssignees = (s?: AbortSignal) => get<{ items: R[] }>("/api/support/admin/assignees", undefined, s);
export const assignTicket = (id: string, assigneeId: string | null) => send<R>("PATCH", `/api/support/admin/tickets/${id}/assignee`, { assigneeId });
export const getEmailOutbox = (status: string, page: number, s?: AbortSignal) => get<Paged<R> & { counts: Record<string, number> }>("/api/admin/email-outbox", { status, page, limit: 25 }, s);
export const retryEmail = (id: string) => send<R>("POST", `/api/admin/email-outbox/${id}/retry`);
export const replyTicket = (id: string, message: string) => send<R>("POST", `/api/support/admin/tickets/${id}/messages`, { message });
export const setTicketStatus = (id: string, status: string) => send<R>("PATCH", `/api/support/admin/tickets/${id}/status`, { status });
export const getContactRequests = (status: string, page: number, s?: AbortSignal) => get<Paged<R>>("/api/support/admin/contact-requests", { status, page, limit: 20 }, s);
export const markContactHandled = (id: string) => send<R>("PATCH", `/api/support/admin/contact-requests/${id}/handled`);
export const getFaqs = (s?: AbortSignal) => get<{ items: R[] }>("/api/support/admin/faqs", undefined, s);
export type FaqInput = { question: string; answer: string; category: string; sortOrder: number; isPublished: boolean };
export const createFaq = (b: FaqInput) => send<R>("POST", "/api/support/admin/faqs", b);
export const updateFaq = (id: string, b: Partial<FaqInput>) => send<R>("PATCH", `/api/support/admin/faqs/${id}`, b);
export const deleteFaq = (id: string) => send<null>("DELETE", `/api/support/admin/faqs/${id}`);
export const getAnnouncements = (s?: AbortSignal) => get<{ items: R[] }>("/api/announcements/admin", undefined, s);
export const createAnnouncement = (b: { title: string; body: string; audience: string; expiresAt?: string }) => send<R>("POST", "/api/announcements/admin", b);
export const updateAnnouncement = (id: string, b: R) => send<R>("PATCH", `/api/announcements/admin/${id}`, b);

// settings + pricing + audit
export const getSettings = (s?: AbortSignal) => get<{ settings: R[]; note: string }>(`${A}/settings`, undefined, s);
export const saveSettings = (values: Record<string, number | null>, reason?: string) => send<{ settings: R[]; note: string }>("PATCH", `${A}/settings`, { values, reason: reason || undefined });
export const getIntegrations = (s?: AbortSignal) => get<{ items: R[]; support: R[] }>(`${A}/integrations`, undefined, s);
export const getSettingsHistory = (page: number, s?: AbortSignal) => get<Paged<R>>(`${A}/settings/history`, { page, limit: 10 }, s);
export const getPricingRules = (s?: AbortSignal) => get<{ items: R[] }>("/api/pricing/admin", undefined, s);
export const createPricingRule = (b: R) => send<R>("POST", "/api/pricing/admin", b);
export const updatePricingRule = (id: string, b: R) => send<R>("PATCH", `/api/pricing/admin/${id}`, b);
export const getAuditLogs = (q: Q, s?: AbortSignal) => get<Paged<R>>(`${A}/audit-logs`, { ...q, limit: 30 }, s);

/** Stage 41: financial reports (CSV download). Dates are UTC days, YYYY-MM-DD. */
export type ReportName = "transactions" | "deposits" | "withdrawals" | "revenue";
const REPORT_PATHS: Record<ReportName, string> = { transactions: "/api/admin/reports/transactions", deposits: "/api/admin/reports/deposits", withdrawals: "/api/admin/reports/withdrawals", revenue: "/api/admin/reports/revenue" };
export const downloadReport = (name: ReportName, f: { from: string; to: string; type?: string; status?: string }) =>
  apiDownload(REPORT_PATHS[name], { from: f.from, to: f.to, format: "csv", type: name === "transactions" ? f.type : undefined, status: name === "transactions" || name === "withdrawals" ? f.status : undefined }, `boostora-${name}.csv`);

// Stage 3: Korapay pay-in monitoring and provider reconciliation.
export const getKorapayDeposits = (status?: string, q?: string, s?: AbortSignal) => get<R>("/api/financial/admin/deposits", { status, q }, s);
export const reconcileKorapayDeposit = (id: string) => send<R>("POST", `/api/financial/admin/deposits/${id}/reconcile`);
export const resolveKorapayDepositMismatch = (id: string, action: "CREDIT_VERIFIED_AMOUNT" | "MARK_REFUND_AT_PROVIDER", note: string, currentPassword: string) => send<R>("POST", `/api/financial/admin/deposits/${id}/resolve-mismatch`, { action, note, currentPassword });
