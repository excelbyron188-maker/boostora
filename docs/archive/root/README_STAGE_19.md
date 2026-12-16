# Boostora — Stage 19: Advertiser Frontend

The Advertiser area (`boostora-web/src/app/advertiser`) is now built on the real API. No sample data is used on these screens.

## Screens
| Route | What it does | API |
|---|---|---|
| `/advertiser` | Overview: ad wallet, running/delivered/spend stats, recent campaigns | `GET /api/wallet/summary`, `/api/campaigns/summary`, `/api/campaigns` |
| `/advertiser/create` | Pick platform + engagement (live prices), quantity, link, instructions; server price quote; review; pay and submit or save draft | `GET /api/pricing`, `POST /api/campaigns/quote`, `POST /api/campaigns` (Idempotency-Key) |
| `/advertiser/campaigns` | Search, status chips, platform filter, paged list | `GET /api/campaigns` |
| `/advertiser/campaigns/[id]` | Progress, money breakdown, pause / resume / stop / cancel (with confirmations), add quantity, pay a draft, refund request, history | `GET /api/campaigns/:id`, `/history`, `PATCH /:id/status`, `POST /:id/increase`, `/:id/submit`, `/:id/refund-requests` |
| `/advertiser/orders` | Order history across all campaigns | `GET /api/campaigns/history` |
| `/advertiser/refunds` | Refund requests, withdraw a pending one | `GET /api/campaigns/refund-requests`, `POST .../cancel` |
| `/advertiser/wallet`, `/wallet/deposits` | Balance, transactions with a detail sheet, deposit history | `GET /api/wallet/summary`, `/api/wallet/transactions` |
| `/advertiser/profile` | Account details, links to everything else, sign out | session |
| `/advertiser/notifications`, `/support`, `/support/tickets/*`, `/security` | Same screens as the Earner area, now area-aware (links stay inside `/advertiser`; Campaign ticket topic added) | existing APIs |

## Changes outside the Advertiser folder
- `src/lib/area.ts` (new): `useBase()` so shared screens link to the right area. Earner support, notifications, security, new-ticket pages and the notification bell now use it.
- `src/lib/nav.ts`: Profile tab stays highlighted on order history, refunds, notifications, support and security; the Stage 16 placeholder map for the Advertiser area was removed together with the catch-all page.
- `boostora-api/src/routes/wallet.routes.ts`: `GET /api/wallet/transactions` accepts an optional `?type=` (e.g. `DEPOSIT`) used by deposit history. Invalid values are ignored.

## Money rules kept
Prices, totals, balances, refund limits and every status rule come from the API. The create screen shows the server's quote; the "add quantity" cost line is a preview only, the server charges its own locked-in price. Create and increase send an Idempotency-Key, so a double tap or retry charges once.

## Honest limitations
- **No online funding yet.** The API has no advertiser deposit endpoint (Paystack/Korapay are deferred to Stage 24). The wallet screen says so and points to a payments support ticket; deposits are credited by an admin (manual deposit) and then appear in deposit history.
- **Not executed here:** the build environment had no network, so `npm install`, `npm run typecheck`, `npm run build` and `npm test` were NOT run. Only the pure rules module was exercised with a throwaway script (passed) and the new files were syntax-parsed. Run `npm install && npm run typecheck && npm test && npm run build` in `boostora-web` first and send me any errors.
- `tests/advertiser-rules.test.ts` (new) covers the rules module; there are no component or end-to-end tests yet (Stage 25).
- The campaign `reviewReason` is shown for rejected campaigns; the API must return it on `GET /api/campaigns/:id` (it returns the full campaign row).
- Not verified against a live database or a running API.
