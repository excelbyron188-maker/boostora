# Boostora — Stage 35: Analytics and Visual Data Presentation

## Status
Implemented. **Partly verified.** New and existing pure-logic tests were run on a stand-in for Vitest, the chart components were rendered to HTML and viewed in headless Chromium at 360px (unstyled by the real Tailwind build). Real Vitest, a typecheck, lint, `next build`, Prisma, a database, the two new SQL queries and the real styled screens were **not** run (no package install or database possible here). Stage 25A is still outstanding; Stages 26-35 have never been built together.

## Objective and starting point
Add charts that use real server data. Before this stage: the admin overview already received daily sign-up and submission series from `/api/admin/analytics/overview` but showed only tables; the earner and advertiser screens had totals but no history (Stages 29 and 30 left charts for this stage because no endpoint gave reliable per-day figures).

## What changed
1. **Chart pieces, no chart library** (plain SVG, no new dependency): `BarChart` (daily bars, single or stacked, axis always starts at zero, up to three tick labels, sparse date labels, empty state) and `DistributionBar` (one split bar plus a list of label, count and percentage). Each chart has a text summary (`aria-label`) and a hidden table of every day's values; series are named in a legend, so colour is never the only cue.
2. **Admin overview** (Activity section, uses the existing endpoint, no backend change): new sign-ups per day (earners / advertisers), task submissions per day (approved / waiting / rejected / cancelled), campaigns by status, tasks by status. Follows the existing 7/30/90 selector.
3. **Earner wallet** (`/earner/wallet`): "Earnings overview" with 7/30/90 days: approved rewards per day, total approved rewards, tasks approved, and all-time submissions by outcome.
4. **Advertiser dashboard** (`/advertiser`, shown only when there are campaigns): "Engagements delivered" with 7/30/90 days: approved engagements per day, period total, and the existing all-time completed-of-quantity figure.

## Backend change (additive, read only)
Two new GET endpoints, because no existing endpoint returns per-day history:
- `GET /api/tasks/me/activity?days=` (earner only): the caller's approved submissions per UTC day (count and sum of `rewardKobo`) and submissions sent per day.
- `GET /api/campaigns/activity?days=` (advertiser only): approved submissions per UTC day on the caller's own campaigns (counts only).

`days` is 1-90 (default 30), validated with Zod; same auth middleware, role check and global rate limit as neighbouring routes; each user sees only their own rows. Days with no activity are returned as zeros (`src/lib/activity-series.ts`). No schema change, no migration, no write, no change to any financial calculation, ledger, reward or refund logic. **Deploy the API before the frontend.** Rollback: revert both; nothing to undo in the data.

## Metric sources
| Chart | Source | Meaning |
|---|---|---|
| Earner: approved rewards per day | `GET /api/tasks/me/activity` (`TaskSubmission`, status APPROVED, by `reviewedAt`, sum of `rewardKobo`) | Same rule as `/api/tasks/me/summary`. **Not** the wallet balance and not withdrawable money by itself. Pending rewards are excluded and the screen says so. |
| Earner: submissions by outcome | `GET /api/tasks/me/summary` (`counts`) | All-time counts per status. |
| Advertiser: engagements per day | `GET /api/campaigns/activity` (approved submissions on the advertiser's campaign tasks, by `reviewedAt`) | Counts only. No money charted, no impressions, clicks or conversions (not measured). |
| Advertiser: completed of quantity | `GET /api/campaigns/summary` (`totalCompleted`, `totalQuantity`, drafts excluded) | Existing figures. |
| Admin: sign-ups, submissions per day | `GET /api/admin/analytics/overview` (`signupsByDay`, `submissionsByDay`) | Sign-ups by creation day; submissions by the day sent, split by status now. |
| Admin: campaigns / tasks by status | same endpoint (`campaigns.byStatus`, `tasks.byStatus`) | Current counts. |

All daily buckets are UTC and the screens say so. The admin series starts at the endpoint's `since` time, so its first day can be a part day (stated under the charts). Admin analytics stay behind the existing admin role middleware; an earner or advertiser cannot reach them.

## Files created
- API: `src/lib/activity-series.ts`, `tests/activity-series.test.ts`
- Web: `src/lib/analytics.ts`, `src/components/charts/bar-chart.tsx`, `distribution-bar.tsx`, `period-picker.tsx`, `src/components/earner/earnings-overview.tsx`, `src/components/advertiser/engagements-overview.tsx`, `tests/analytics.test.ts`
- `README_STAGE_35.md`

## Files modified
- API: `src/routes/tasks.routes.ts`, `src/routes/campaigns.routes.ts` (one route each, placed before the `/:taskId` and `/:id` routes)
- Web: `src/app/admin/page.tsx`, `src/app/advertiser/page.tsx`, `src/app/earner/wallet/page.tsx`, `src/lib/earner-api.ts`, `src/lib/advertiser-api.ts`

## Not changed
Package manifests (no dependency added), Prisma schema, authentication, task allocation, rewards, wallet, withdrawals, campaign funding and refunds, navigation, every other screen.

## Checks actually executed
| Check | Result |
|---|---|
| TypeScript syntax parse of all 16 new/edited source and test files | Passed, 0 syntax errors |
| New tests (`activity-series` 5, `analytics` 11) on a Vitest stand-in | 16 of 16 passed |
| All other test files on the stand-in (API 9 files, web 13 files, including the web-to-API contract test that now covers the two new routes) | All passed that could load. Not run: `integrations`, `ticket-search`, `notification-entity` (API) and `nav-helpers`, `onboarding` (web) need packages that are not installed |
| Charts server-rendered, opened in headless Chromium at 360px: bars, stacked bars, empty state, distribution bar | Rendered correctly; no horizontal overflow. Styled with a hand-written CSS stand-in, not the Tailwind build |
| Real Vitest, typecheck, lint, `next build`, Prisma, database, the two SQL queries, browser tests of the real screens, 320px and tablet checks, regression checklist | **Not run** |

## Known limitations
- The two new SQL queries are unexecuted. They follow the pattern of the existing analytics queries (`date_trunc('day', ...)` on `TaskSubmission`); check them against a real PostgreSQL first.
- Earner and advertiser charts count approvals by `reviewedAt` in UTC days; a user in Lagos sees UTC days (stated on screen).
- Earner rewards chart is approved work, not ledger entries; referral commissions, withdrawals and adjustments are not in it.
- Advertiser has no spend-over-time chart: per-day spend is not stored, and deriving it would be inventing data. Spend stays in "Where your money is".
- No withdrawal-history or admin money-over-time chart: no per-day source exists. Admin money stays as the existing tables.
- Admin first day can be a part day. A very busy platform may want a pre-aggregated table later.
- Raw per-day queries are unindexed on `reviewedAt`; fine at small scale, revisit as data grows.
- Chart colours follow the existing green palette (Boostora's info tone is the same hue as brand green, so it is not used). Lime bars have a thin outline for contrast. Dark mode (Stage 36) is not handled yet.

## To verify on a real build
Earner with no history (empty chart message), with approvals on several days, with a pending submission (not counted); balance card unchanged; 7/30/90 switching; advertiser with and without campaigns; admin sign-up and submission charts match the tables; a non-admin gets 403 on admin analytics, an advertiser gets 403 on `/api/tasks/me/activity` and an earner on `/api/campaigns/activity`; `days=0` and `days=500` return 400; screen reader reads the chart summaries; 320px width.

## Recommendation
Stage 35 is safe to keep as is but **not safe to build on blindly**: run Stage 25A (install, typecheck, build, migrations, real tests, browser smoke tests) and verify Stages 26-35 together, including the two SQL queries, before Stage 36.
