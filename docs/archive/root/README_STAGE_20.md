# Boostora — Stage 20: Admin Frontend

The Admin area (`boostora-web/src/app/admin`) now runs on the real API. The Stage 16 placeholder pages and sample data are gone from it. Desktop-first (sidebar + header), responsive down to phones (menu drawer, tables scroll inside their own box).

## Screens
| Route | What it does | API |
|---|---|---|
| `/admin` | Queues waiting (submissions, campaigns, withdrawals, refunds, flags, tickets, social accounts), users, money totals, activity for 7/30/90 days | `/api/admin/overview`, `/analytics/overview`, `/campaigns/budget-summary`, `/api/financial/admin/financial-summary` |
| `/admin/users`, `/users/[id]` | Search/filter all accounts; profile, wallet, work, sign-ins, status history; activate / deactivate / suspend / ban / reinstate; restrict or lift an earner | `/api/admin/users*`, `/review/users/:id/restrict`, `/unrestrict` |
| `/admin/advertisers` | Spend, campaigns, record a manual deposit | `/api/admin/advertisers`, `/api/financial/admin/manual-deposits` |
| `/admin/social-accounts` | Verify / reject with a reason | `/api/social-accounts/admin*` |
| `/admin/review`, `/review/[id]` | Submission queue (status, platform, risk, search, sort); evidence (screenshot, link, username), duplicate and shared-IP checks, attempts, history; approve / reject with reason code, final-rejection option | `/api/admin/review/queue`, `/submissions/:id`, `/decision` |
| `/admin/review/flags` | Fraud flags: confirm / dismiss (note required), monitoring summary, duplicate-proof groups | `/api/admin/review/flags*`, `/monitor/*` |
| `/admin/tasks` | List, create, edit (reward, spots, proof, expiry), pause / resume / archive. Campaign tasks are read-only | `/api/admin/tasks*`, `/api/admin/business/tasks*` |
| `/admin/campaigns`, `/campaigns/[id]` | Approval queue and all campaigns, budget summary; approve, reject (reason), pause / resume / stop (reason) | `/api/admin/campaigns*` |
| `/admin/campaigns/refunds` | Approve (credits wallet once) or decline (reason) refund requests | `/api/admin/refund-requests*` |
| `/admin/withdrawals` | By status; approve, start processing, mark paid, mark failed, reject (note required); full bank number only after a confirmation (the API audit-logs each view) | `/api/financial/admin/withdrawals*` |
| `/admin/transactions` | Ledger filters (type, status, reference, user, dates) with sum; record manual deposit (two-step confirm) | `/api/admin/transactions` |
| `/admin/referrals` | Pay or cancel pending commissions | `/api/referrals/admin/commissions*` |
| `/admin/support`, `/support/[id]` | Tickets (reply, change status), contact-form messages | `/api/support/admin/*` |
| `/admin/content` | FAQs (add, edit, hide, delete), announcements (create, turn on/off) | `/api/support/admin/faqs*`, `/api/announcements/admin*` |
| `/admin/settings` | Withdrawal minimum, referral rates, refund window, attempts per task, with change history; campaign prices and earner rewards | `/api/admin/settings*`, `/api/pricing/admin*` |
| `/admin/audit-logs` | Filter by action, record, person, dates; expand details | `/api/admin/audit-logs` |

## Other changes
- `admin-shell.tsx`: header search opens the Users list; the bell shows how many reviews are waiting (refreshes every minute); the active menu item is the most specific match.
- `nav.ts`: added "Fraud flags" and "Refund requests"; the Stage 16 admin placeholder map and catch-all page were removed. `placeholder-page.tsx` deleted.
- New: `lib/admin-api.ts`, `lib/admin-rules.ts` (what each status offers; mirrors server rules), `components/admin/kit.tsx` (filters, pager, reason dialog), `components/admin/manual-deposit.tsx`, `tests/admin-rules.test.ts` (20 tests).
- No backend files changed.

## Rules kept
Every decision, amount and permission is checked by the API; the buttons only mirror its rules and a stale screen gets the API's error, never a wrong change. Reject / fail / suspend / dismiss need a written reason. Money-moving actions (mark paid, approve refund, pay commission, manual deposit) ask for confirmation. Amounts are shown from integer kobo; what you type is converted with string handling only.

## What was run
In the build environment: `npm install` OK, `npm run typecheck` clean, `npm test` 60/60 passed, `next build` compiled all pages. For the build only, the Google Font download was stubbed (the sandbox has no access to fonts.googleapis.com) and `layout.tsx` was restored afterwards, so the shipped file is unchanged. **Not done:** nothing was run against a live database or a running API, no browser/visual check, no component or end-to-end tests (Stage 25).

## Honest limitations
- Response shapes were taken from the route code, not from live calls. A field name that differs would show an empty cell rather than break the page; tell me what looks wrong.
- Fraud-flag duplicate monitor shows the 30-day default window and the four kinds; it has no custom range.
- No advertiser detail page; advertiser data is split between Users, Advertisers and Campaigns.
- No manual way to create admin accounts or edit pricing history from the screen (scripts only, as before).
- Email delivery, payment and payout integrations are still deferred (Stage 24).
