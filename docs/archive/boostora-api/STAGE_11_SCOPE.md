# Boostora Stage 11 — Campaign & Order Management (advertiser side)

All endpoints are under `/api/campaigns`, advertiser accounts only. The advertiser id always comes from the sign-in token, so one advertiser can never read or change another's campaigns, events or refund requests (a wrong id returns 404).

## Listing and search
`GET /api/campaigns` — query: `q` (matches title, target link or exact campaign id), `status` (one or several, comma-separated), `platform`, `engagementType`, `from`, `to` (created date), `sort` (`createdAt|budgetKobo|quantity|completedCount|spentKobo`), `order` (`asc|desc`), `page`, `limit` (max 50). Invalid filter values return 422.
Every campaign includes `remainingQuantity`, `progressPercent` and `expenditure` (`fundedKobo`, `spentKobo`, `returnedKobo`, `heldKobo`, `netSpendKobo`).

## Details, summary, history
- `GET /:id` — campaign plus `refund` (eligibility, maximum refundable amount, window end, pending request id).
- `GET /summary` — counts by status, totals of quantity/completed, total expenditure, pending refund requests.
- `GET /history` — order history across all campaigns, and `GET /:id/history` for one campaign. Events: created/draft, submitted, quantity increased, paused, resumed, cancelled, stopped, unspent refunded, refund requested/approved/rejected/cancelled. Money events carry `amountKobo`.

## Status changes — `PATCH /:id/status` `{ action }`
| Action | Allowed from | Notes |
|---|---|---|
| PAUSE | ACTIVE, APPROVED | |
| RESUME | PAUSED | |
| CANCEL | DRAFT, PENDING_APPROVAL, APPROVED, ACTIVE, PAUSED | **Only if nothing has been delivered** (no completed engagements, nothing spent). Unspent funds returned. |
| STOP | ACTIVE, PAUSED | Ends a running campaign early → `STOPPED`. Unspent funds returned once. |
Behaviour change from Stage 10: cancel used to be allowed on a partly delivered campaign; it is now blocked and STOP is used instead. Final statuses set `finishedAt`.

## Quantity increase — `POST /:id/increase` `{ additionalQuantity }`
Allowed for PENDING_APPROVAL, APPROVED, ACTIVE, PAUSED. Charged at the **campaign's own locked-in unit price**, never a client price; the pricing rule must still be active and the new total within its maximum. Needs enough confirmed wallet funds (402 otherwise). Optional `Idempotency-Key` header: a retry with the same key never charges twice. Ledger reference `CAMPINC-<eventId>`.

## Refunds
- Unspent funds return automatically on cancel, stop (and, in Stage 12, rejection).
- **Refund requests** cover money already spent on delivered engagements (e.g. a quality complaint). Eligible when the campaign is COMPLETED or STOPPED, something was spent, it is inside `REFUND_WINDOW_DAYS` (default 7) of `finishedAt`, nothing is already refunded beyond the spend, and no request is pending.
- `GET /:id/refund-eligibility`, `POST /:id/refund-requests` `{ reason (10+ chars), amountKobo? }` (omit amount for the full refundable amount), `GET /refund-requests`, `GET /refund-requests/:requestId`, `POST /refund-requests/:requestId/cancel` (pending only).
- Statuses: PENDING, APPROVED, REJECTED, CANCELLED.

## Also fixed
Campaign totals above the 32-bit database limit (about ₦21.4 million) are now rejected up front instead of failing in the database.

## Not done / not verified
- **Not compiled and not run against PostgreSQL** (no network here to install dependencies). Executed: 12 unit checks of the pure rules (`tests/campaign-rules.test.ts`, run through a stand-in for vitest), a syntax check of all files, and a schema sanity check. **Route handlers and the migration have never been run.** Please run `npx tsc --noEmit` and the migration and tell me any errors.
- **Admin side of refunds does not exist yet.** `resolveRefundRequest` (in `services/campaign-funds.ts`) credits the wallet once and is ready, but no endpoint calls it until Stage 12, so requests stay PENDING for now.
- **Nothing delivers engagements yet.** Approved campaigns do not turn into earner tasks until Stage 12/13, so `completedCount` and `spentKobo` stay 0 and refund requests cannot be exercised end to end. `COMPLETED` is not set automatically yet.
- No campaign editing (title/link) and no draft editing; no `/balance`, `/service/list`-style API endpoints from the original spec.
- Rate limiting is not applied to the new endpoints.
