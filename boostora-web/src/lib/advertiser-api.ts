/** Typed calls to the Advertiser endpoints of the Boostora API. Prices, totals, balances and every status rule come from the API; nothing is calculated here. */
import { api } from "./api";
import type { Paged } from "./earner-api";

export type CampaignStatus = "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "ACTIVE" | "PAUSED" | "COMPLETED" | "STOPPED" | "REJECTED" | "CANCELLED";
export type Expenditure = { fundedKobo: number; spentKobo: number; returnedKobo: number; heldKobo: number; netSpendKobo: number };
export type Campaign = {
  id: string; title: string; platform: string; engagementType: string; targetUrl: string; instructions: string | null; status: CampaignStatus;
  quantity: number; completedCount: number; remainingQuantity: number; progressPercent: number;
  unitPriceKobo: number; budgetKobo: number; fundedKobo: number; spentKobo: number; refundedKobo: number; spentRefundedKobo: number;
  reviewReason?: string | null; createdAt: string; submittedAt: string | null; finishedAt: string | null; expenditure: Expenditure;
};
export type RefundEligibility = { eligible: boolean; reason: string | null; maxRefundKobo: number; windowEndsAt: string | null; pendingRequestId: string | null };
export type CampaignDetail = Campaign & { refund: RefundEligibility };
export type CampaignEvent = { id: string; type: string; amountKobo: number | null; quantityDelta: number | null; note: string | null; createdAt: string };
export type OrderEvent = CampaignEvent & { campaign: { id: string; title: string; platform: string; engagementType: string } };
export type RefundRequest = { id: string; campaignId: string; amountKobo: number; reason: string; status: string; reviewReason?: string | null; createdAt: string; campaign: { id: string; title: string; platform?: string; engagementType?: string } };

export type CampaignFilters = { q?: string; status?: string; platform?: string };
export const getCampaigns = (f: CampaignFilters, page: number, signal?: AbortSignal) => api<Paged<Campaign>>("/api/campaigns", { query: { q: f.q, status: f.status, platform: f.platform, page, limit: 15 }, signal });
export type CampaignSummary = { campaignCounts: Partial<Record<CampaignStatus, number>>; totalCampaigns: number; totalQuantity: number; totalCompleted: number; expenditure: Expenditure; pendingRefundRequests: number };
export const getCampaignSummary = (signal?: AbortSignal) => api<CampaignSummary>("/api/campaigns/summary", { signal });
/** Approved engagements per day across the advertiser's campaigns (UTC days, zero-filled by the API). Counts only. */
export type EngagementActivity = { periodDays: number; since: string; timezoneNote: string; engagements: { day: string; count: number; kobo: number }[]; totals: { engagements: number } };
export const getEngagementActivity = (days: number, signal?: AbortSignal) => api<EngagementActivity>("/api/campaigns/activity", { query: { days }, signal });
export const getCampaign = (id: string, signal?: AbortSignal) => api<CampaignDetail>(`/api/campaigns/${id}`, { signal });
export const getCampaignHistory = (id: string, signal?: AbortSignal) => api<{ items: CampaignEvent[] }>(`/api/campaigns/${id}/history`, { signal });
export const getOrderHistory = (page: number, signal?: AbortSignal) => api<Paged<OrderEvent>>("/api/campaigns/history", { query: { page, limit: 25 }, signal });

export type PricingItem = { id: string; platform: string; engagementType: string; unitPriceKobo: number; minQuantity: number; maxQuantity: number };
export const getPricing = (signal?: AbortSignal) => api<{ currency: "NGN"; items: PricingItem[] }>("/api/pricing", { signal });
export type Quote = { platform: string; engagementType: string; quantity: number; unitPriceKobo: number; totalKobo: number; availableBalanceKobo: number; sufficientFunds: boolean; shortfallKobo: number };
export const getQuote = (b: { platform: string; engagementType: string; quantity: number }, signal?: AbortSignal) => api<Quote>("/api/campaigns/quote", { method: "POST", body: b, signal });
export type NewCampaign = { platform: string; engagementType: string; quantity: number; title: string; targetUrl: string; instructions?: string; saveAsDraft: boolean };
/** The idempotency key makes a retry (double tap, bad connection) create the campaign and take the money only once. */
export const createCampaign = (b: NewCampaign, idempotencyKey: string) => api<Campaign>("/api/campaigns", { method: "POST", body: b, headers: { "Idempotency-Key": idempotencyKey } });
export const submitDraft = (id: string) => api<Campaign>(`/api/campaigns/${id}/submit`, { method: "POST" });

export type CampaignAction = "PAUSE" | "RESUME" | "CANCEL" | "STOP";
export const changeCampaignStatus = (id: string, action: CampaignAction) => api<Campaign & { refundedKobo: number; toppedUpKobo: number }>(`/api/campaigns/${id}/status`, { method: "PATCH", body: { action } });
export const increaseCampaign = (id: string, additionalQuantity: number, idempotencyKey: string) => api<Campaign & { chargedKobo: number }>(`/api/campaigns/${id}/increase`, { method: "POST", body: { additionalQuantity }, headers: { "Idempotency-Key": idempotencyKey } });
export const requestRefund = (id: string, b: { reason: string; amountKobo?: number }) => api<RefundRequest>(`/api/campaigns/${id}/refund-requests`, { method: "POST", body: b });
export const getRefundRequests = (page: number, signal?: AbortSignal) => api<Paged<RefundRequest>>("/api/campaigns/refund-requests", { query: { page, limit: 15 }, signal });
export const cancelRefundRequest = (id: string) => api<RefundRequest>(`/api/campaigns/refund-requests/${id}/cancel`, { method: "POST" });

export const getTransactionsByType = (type: string | undefined, page: number, signal?: AbortSignal) =>
  api<Paged<import("./earner-api").WalletTransaction>>("/api/wallet/transactions", { query: { type, page, limit: 20 }, signal });

/** Stage 41: API keys for the public /api/v1 endpoints. The full key is returned once, when it is created. */
export type ApiKeyInfo = { id: string; name: string; prefix: string; lastUsedAt: string | null; revokedAt: string | null; createdAt: string };
export const listApiKeys = (signal?: AbortSignal) => api<{ items: ApiKeyInfo[]; maxActive: number }>("/api/api-keys", { signal });
export const createApiKey = (b: { name: string; password: string }) => api<ApiKeyInfo & { key: string }>("/api/api-keys", { method: "POST", body: b });
export const revokeApiKey = (id: string) => api<{ id: string }>(`/api/api-keys/${encodeURIComponent(id)}`, { method: "DELETE" });
