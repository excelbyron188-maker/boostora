/**
 * Pure helpers for the Advertiser home screen (no React, no network), so they can be tested on their own.
 * They only arrange data the API already returned. Nothing here calculates a balance, price or refund.
 */
import type { CampaignStatus, OrderEvent } from "./advertiser-api";
import type { WalletTransaction } from "./earner-api";
import { eventLabel } from "./advertiser-rules";

/** Campaign statuses in lifecycle order. These are the only statuses the system defines. */
export const STATUS_ORDER: CampaignStatus[] = ["DRAFT", "PENDING_APPROVAL", "APPROVED", "ACTIVE", "PAUSED", "COMPLETED", "STOPPED", "REJECTED", "CANCELLED"];

/** Statuses that have at least one campaign, in lifecycle order, for the "Campaigns by status" row. */
export function statusBreakdown(counts: Partial<Record<CampaignStatus, number>>): { status: CampaignStatus; count: number }[] {
  return STATUS_ORDER.flatMap(status => { const count = counts[status] ?? 0; return count > 0 ? [{ status, count }] : []; });
}

export type AdvertiserActivity = {
  id: string; at: string; title: string; detail?: string; href: string;
  /** Real amount in kobo from the API. `credit` is only true for money arriving in the wallet from a deposit. */
  amountKobo?: number; credit?: boolean;
};

/** One short feed built from existing campaign events and deposit transactions, newest first. A view over existing data, not a second ledger. */
export function buildAdvertiserActivity(events: OrderEvent[], deposits: WalletTransaction[], limit = 6): AdvertiserActivity[] {
  const items: AdvertiserActivity[] = [];
  for (const e of events) {
    items.push({ id: `e-${e.id}`, at: e.createdAt, title: eventLabel(e.type), detail: e.campaign.title, href: `/advertiser/campaigns/${e.campaign.id}`, amountKobo: e.amountKobo ?? undefined });
  }
  for (const t of deposits) {
    if (t.type !== "DEPOSIT" || t.status !== "COMPLETED") continue;
    items.push({ id: `d-${t.id}`, at: t.createdAt, title: "Deposit recorded", detail: t.description, href: "/advertiser/wallet/deposits", amountKobo: Math.abs(t.amountKobo), credit: true });
  }
  return items.filter(i => !Number.isNaN(Date.parse(i.at))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, limit);
}
