# Stage 18 — Earner Frontend

Every Earner screen is now a real screen connected to the API. No sample data is used anywhere in the Earner area (the `Sample data` badge remains only on the Advertiser and Admin home previews, which are Stages 19 and 20).

## Setup after unzipping
1. `cd boostora-api && npm install && npx prisma generate` (no schema change in this stage, so no new migration; if you have not yet run the Stage 17 migration, run it: `npx prisma migrate dev --name stage17_auth_tokens`)
2. `npx tsc --noEmit && npm test && npm run dev` (API on :4000)
3. `cd ../boostora-web && npm install`, `cp .env.example .env.local`, `npm run typecheck && npm test && npm run dev` (web on :3000)
4. To try the Earner area you need an active EARNER account and some tasks. Tasks are created when an admin approves an advertiser campaign (Stage 12), so for a first look create an advertiser, fund it with `POST /api/financial/admin/manual-deposits`, submit a campaign and approve it as an admin. See `boostora-api/README_STAGE_12.md`.

## Screens (all under `/earner`)
| Route | What it does |
|---|---|
| `/earner` | Home: available balance, pending rewards, total earned, task counts, open tasks, latest announcement, notification bell, "verify an account" prompt when the API requires it |
| `/earner/tasks` | Marketplace: search, platform chips, sort, "hide tasks I already did", load more |
| `/earner/tasks/[taskId]` | Task details, **Start**, link to the target, countdown to the earliest submit time, proof form (screenshot / username / link, whichever the task asks for), earlier attempts with rejection reasons, "start expired" handling |
| `/earner/tasks/history` | Submissions by status, totals, detail sheet with the proof, cancel while pending |
| `/earner/wallet` | Balance, pending, reserved by withdrawals, transaction list with references |
| `/earner/wallet/withdrawals` | Request a withdrawal (minimum and balance checked, retry-safe), history, details with admin note |
| `/earner/wallet/bank-accounts` | Add, set default, remove (only the last four digits are ever shown) |
| `/earner/referral` | Code, link, copy/share, counts, pending vs paid commission, referral and commission history |
| `/earner/social-accounts` | Add, edit, resubmit, remove, verification status and rejection reasons |
| `/earner/notifications` | Notifications (read / unread, read all) and platform announcements |
| `/earner/support` | Own tickets, FAQs, contact channels; `/support/tickets/new`, `/support/tickets/[id]` (thread, reply, close) |
| `/earner/profile`, `/earner/security` | Account summary and links; change password and recent sign-ins |

A restricted account (under fraud review) sees a banner on every screen and the actions the API blocks are disabled.

## What changed in the backend (small, needed by these screens)
- `GET /api/wallet/summary` now also returns `minWithdrawalKobo`, so the withdrawal screen can check the minimum before sending. The API still enforces it.
- `POST /api/auth/change-password` (current password required, rate limited, audited, security notification). It ends every other session via `passwordChangedAt` and returns a fresh token for the device that made the change.
- `GET /api/auth/login-history` — the person's last 20 sign-ins (time, IP address, device) from the audit log.

## What changed in the frontend
- New: `lib/earner-api.ts` (typed calls), `lib/earner-rules.ts` (pure checks), `lib/format.ts`, `lib/banks.ts`, `lib/use-api.ts`, `lib/use-paged.ts`, `lib/use-now.ts`, `lib/image.ts`, `components/earner/*`, all pages above.
- `lib/api.ts`: custom headers (used for `Idempotency-Key`), raw image upload, authenticated image download (screenshots are private, so `<img src>` cannot be used), `tokenStore.replace`.
- The old `earner/[...slug]` placeholder route and `EARNER_PAGES` were removed. The bottom nav keeps **Profile** highlighted on its sub-screens.

## Behaviour worth knowing
- **Money:** every amount stays integer kobo end to end. What a person types is turned into kobo with string handling only. The wallet shows the API's `availableBalanceKobo`; the frontend never computes a balance.
- **Withdrawals:** each request carries an `Idempotency-Key`. Retrying the same amount and bank after a dropped connection reuses the key, so a double tap cannot create two withdrawals; a new key is made after the API gives a definite answer.
- **Screenshots:** the browser shrinks images larger than 2 MB (longest side 1600 px, JPEG) before upload; the API's limit is `MAX_UPLOAD_BYTES` (default 2 MB). Duplicate and reuse detection stays on the API.
- **Client checks are conveniences.** Proof rules, withdrawal limits, bank and social-account validation are repeated by the API, which is the authority.

## Executed vs. not executed
**Executed here:** TypeScript parse of all 104 web and 52 API source files (0 syntax errors); a check that every `@/` import in the web app resolves and every named import exists in its target (99 files, 0 problems); 17 new unit checks for `earner-rules` and `format` (proof rules, image rules, countdowns, withdrawal amounts, bank and social forms, idempotency keys, contact links, dates, device names) plus the existing money and path checks, run through a small stand-in for vitest because `npm install` was not possible in this environment.

**Not executed:** `npm install`, `tsc` type-check, `next build`, `vitest`, the Prisma client generation, the API itself, any request between the web app and the API, and every screen in a browser. The two new auth endpoints are untested. Expect small type errors or class-name issues on first run; send me the output and I will fix them.

## Known gaps
- **No edit for bank accounts.** The API has add, set default and delete only. To change an account, remove it (not possible while a withdrawal is active) and add the new one. There is also no way for an earner to cancel a withdrawal; admins reject it.
- **No profile editing** (name, email, username): no API exists for it yet.
- The bank list is a fixed list of common Nigerian banks and nothing checks the account number or name with a bank (no provider connected). Replace it with the payout provider's list in Stage 24.
- Pages are client components, so there are no per-page browser titles yet.
- Notifications are plain text; they do not link to the task or withdrawal they mention (the API stores no link).
- Login history shows the IP and browser the API recorded; it is not a device list and cannot sign out a single device.
- Session token is still kept in browser storage (Stage 23 reviews httpOnly cookies). Email delivery is still not connected.
- Layout checked by reading only: nothing has been looked at at 375 / 393 / 402 px yet.

## Next
Stage 19 — Advertiser frontend (same pattern: typed calls, real data, shared components). Before that, run the checks above and send me anything that fails.
