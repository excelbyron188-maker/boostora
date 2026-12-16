# Boostora Stage 10 — Advertiser Campaign Creation & Pricing

## Admin-controlled pricing
Prices are not hard-coded. The admin creates a pricing rule per platform + engagement type; no rule means that engagement cannot be advertised.
- Admin: `GET /api/pricing/admin`, `POST /api/pricing/admin`, `PATCH /api/pricing/admin/:id`
  - Fields: `platform`, `engagementType` (e.g. LIKES, FOLLOWS, SUBSCRIBERS, VIEWS — admin's choice, stored uppercase), `unitPriceKobo` (advertiser pays), `earnerRewardKobo` (earner receives; the difference is platform revenue), `minQuantity`, `maxQuantity`, `isActive`.
  - Reward cannot exceed price. Rules are deactivated rather than deleted. Every create/change is audit-logged with before/after values.
  - A price change affects **new** campaigns only. Existing campaigns keep the price they were created with.
- Advertiser: `GET /api/pricing` — active prices (earner reward is not shown).

## Campaign creation (Advertiser)
- `POST /api/campaigns/quote` `{platform, engagementType, quantity}` → unit price, total, wallet balance, `sufficientFunds`, `shortfallKobo`. Saves and charges nothing.
- `POST /api/campaigns` `{title, platform, engagementType, quantity, targetUrl, instructions?, saveAsDraft?}`
  - **No price or budget is accepted from the client.** The server prices it from the pricing rule.
  - The link must be https and on the chosen platform's domain (Instagram, Facebook, TikTok, YouTube, X); Music/Other accept any https link.
  - Default: priced, paid and submitted in one database transaction (`PENDING_APPROVAL`). Insufficient confirmed funds → 402 with the amounts; nothing is created.
  - `saveAsDraft: true` saves an unpaid `DRAFT`.
  - Optional `Idempotency-Key` header: a retry returns the original campaign instead of charging twice.
- `POST /api/campaigns/:id/submit` — submits a draft, re-priced at current rates, then paid.
- `GET /api/campaigns`, `GET /api/campaigns/:id` now include `remainingQuantity` and `progressPercent`.

## Money rules
- Payment is a completed `CAMPAIGN_DEBIT` ledger entry (`CAMPDEBIT-<id>`) holding the funds for that campaign; the advertiser's available balance drops immediately, so the same money cannot fund two campaigns (the advertiser's row is locked during the operation).
- Cancelling returns the unspent part (`fundedKobo − spentKobo`) as a `REFUND` ledger entry (`CAMPREFUND-<id>`), at most once. Cancelling a draft refunds nothing because nothing was charged.
- Campaigns never become active here. They stay `PENDING_APPROVAL` until admin approval (Stage 12). `refundUnspent` in `services/campaign-funds.ts` is ready for the admin rejection flow.

## Not done / not verified
- **Not compiled or run against PostgreSQL** (no network to install dependencies). Verified: syntax check; executed checks of cost calculation, engagement-name normalization and platform link validation.
- Run `npx prisma migrate dev --name stage10_pricing_campaigns` (schema changed: `Campaign` has new columns, new `PricingRule` table).
- Admin approval/rejection (Stage 12) and turning approved campaigns into earner tasks are not built yet, so a submitted campaign currently waits indefinitely.
- Campaign editing, quantity increases and refund *requests* for partly-delivered campaigns belong to Stage 11. Only the automatic refund on cancel exists.
- No admin dashboard UI yet; pricing is managed through the API until the admin frontend stage.
- Suggested engagement names (admin may choose others): Instagram LIKES/FOLLOWS; Facebook LIKES/FOLLOWS/COMMENTS; TikTok LIKES/FOLLOWS; YouTube SUBSCRIBERS/VIDEO_LIKES/VIEWS; MUSIC STREAMS; SHARES.
