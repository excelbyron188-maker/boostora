# Boostora Stage 12 — Admin Campaign Approval & Advertiser Management

All routes are under `/api/admin/...` and require a signed-in ADMIN account (checked on the server for every request; advertisers and earners get 403).

## How a campaign now goes live
1. Advertiser submits and pays (Stage 10) → `PENDING_APPROVAL`, funds held.
2. Admin approves → **`ACTIVE`** and an earner task is created from the campaign (title, link, instructions, platform, engagement, quantity, and the campaign's earner reward). One task per campaign (enforced by a unique link). Earners see it in the normal task list.
3. Every approved earner submission counts one completed engagement and one engagement price as **spent** on the campaign. When the last one is approved the campaign becomes `COMPLETED` and the advertiser is notified.
4. The campaign keeps the price it was created with; the pricing rule can change without affecting it.

## Approval queue and review
- `GET /api/admin/campaigns?status=PENDING_APPROVAL` — the queue, oldest first. Same endpoint lists all campaigns: filters `q` (title, link, campaign id, advertiser username/email), `status` (comma list), `platform`, `engagementType`, `advertiserId`, `from`, `to`, `sort` (`submittedAt|createdAt|budgetKobo|quantity|spentKobo`), `order`, `page`, `limit`. Unsubmitted drafts are never shown to admins.
- `GET /api/admin/campaigns/:id` — campaign, advertiser, advertiser's available wallet balance, the advertiser's campaign counts, the linked task, submissions awaiting review, price check against the current pricing rule, refund eligibility, refund requests and the full event history.
- `POST /api/admin/campaigns/:id/approve` `{ note? }` — only from `PENDING_APPROVAL`; refuses if the advertiser's account is not ACTIVE, or if held funds do not match the budget, or the reward is invalid.
- `POST /api/admin/campaigns/:id/reject` `{ reason }` (5+ characters, required) — `REJECTED`, full payment returned once (`CAMPREFUND-<id>`), advertiser notified with the reason.

## Order management
- `PATCH /api/admin/campaigns/:id/status` `{ action: PAUSE | RESUME | STOP, reason }` — reason required, advertiser notified. Stop returns unspent funds. (Admins cannot CANCEL; that is an advertiser action for undelivered campaigns.)
- Pausing/resuming/stopping now also pauses/resumes/archives the earner task, for advertiser and admin alike (shared code in `services/campaign-lifecycle.ts`). Quantity increases raise the task's spots.
- Admin can no longer change a campaign task's status through the generic task endpoint (409); use the campaign endpoints.

## Money rules added
- **Submissions under review**: stop returns only the money not tied to pending submissions. Each pending submission keeps one engagement price held. When it is later approved the money counts as spent; if rejected, it is returned (`CAMPSUBREFUND-<submissionId>`, once). Because of this, **CANCEL is blocked while submissions are pending** (use STOP).
- `spentKobo + refundedKobo` can never exceed `fundedKobo`; approval is refused (409) if it would.
- Concurrent stop / review operations take the same advertiser lock, so they cannot interleave.

## Disputes (refund requests from Stage 11)
- `GET /api/admin/refund-requests?status=PENDING` (oldest first), `GET /api/admin/refund-requests/:id` (with campaign and history).
- `POST /api/admin/refund-requests/:id/decision` `{ decision: APPROVE | REJECT, reason? }` — reject needs a reason. Approve credits the advertiser once (`CAMPREFREQ-<id>`); earners are not charged back, so the platform absorbs the cost of an approved refund.

## Budget monitoring
`GET /api/admin/campaigns/budget-summary` — campaigns by status, funded/spent/returned totals, money still held for live campaigns, gross margin (spend minus earner rewards on delivered engagements), oldest pending campaign, pending refund requests. `GET /api/admin/overview` now also reports `pendingRefundRequests`.

## Advertiser management
- `GET /api/admin/advertisers?q=&status=&sort=&order=` — advertisers with campaign counts and totals.
- `GET /api/admin/advertisers/:id` — profile (no password data), wallet, campaign counts, expenditure, recent campaigns, pending refund requests, recent deposits.
- `GET /api/admin/advertisers/:id/activity?source=audit|campaign-events` — the advertiser's audit trail, or events on their campaigns.
- Suspending/banning/activating accounts belongs to Stage 15 (full user management).

## Not done / not verified
- **Not compiled and not run against PostgreSQL.** Executed: 15 unit checks of the pure rules (`tests/campaign-rules.test.ts`, through a stand-in for vitest), a syntax check, and a schema consistency check. None of the routes, transactions or the migration have been run. Run `npx tsc --noEmit` and the migration and send me any errors.
- No tests of the database flows (approve → submit → review → complete, stop with pending submissions) yet; Stage 25 should cover them, and I recommend running that flow by hand first.
- Rate limiting is not applied to the new admin endpoints.
- Earner-side task refinements (start tracking, uploads, expiry) are Stage 13; admin fraud review is Stage 14.
- No admin UI; everything is API only.
