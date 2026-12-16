# Boostora — Stage 30: Advertiser Dashboard Enhancement

## Status
Implemented as additions to the existing advertiser home screen. **Not verified by typecheck, tests, build or browser** (no dependency install possible here). Stage 25A gates remain outstanding.

## What changed on `/advertiser`
Order: greeting, wallet balance card (unchanged), quick actions, getting-started card, status notices, stat cards (unchanged), campaigns by status, where your money is, recent campaigns (unchanged), recent activity.

1. **Greeting** — time-of-day greeting with the first name and "Here's what's happening with your campaigns and wallet." (reuses `greetingFor` from Stage 29).
2. **Quick actions** — Create campaign, Campaigns, Orders, Wallet, Deposits, Support, all existing routes.
3. **Status notices** (from the campaign summary): campaigns waiting for approval (funds stay held during review, per the existing cancel/refund copy) and paused campaigns (earners cannot start new tasks).
4. **Campaigns by status** — a count per status that actually exists, in lifecycle order, using the existing status badges. Only the system's nine real statuses are used (Draft, Pending approval, Approved, Active, Paused, Completed, Stopped, Rejected, Cancelled); none were invented.
5. **Where your money is** — keeps four different amounts apart, each with a one-line meaning taken from the backend definitions: Available in wallet, Held for campaigns (funded minus spent minus returned), Spent (net of refunds on spent money), Returned (refunded or released). All values come from the API; nothing is computed in the browser.
6. **Recent activity** — up to 6 items merged from existing campaign events (created, submitted, approved, paused, resumed, completed, refund events, etc.) and completed deposit transactions, newest first, with real amounts, linking to the campaign or deposits. Loading, error with retry, and empty states covered.
7. **First-time state** — the existing "No campaigns yet" empty state with the Create campaign link is unchanged; nothing is created automatically.

## Deliberately not done
- No impressions, clicks or conversions (the platform does not measure them).
- No campaign-performance chart: only totals and per-campaign progress exist; time-series belongs to Stage 35.

## Files created
`src/lib/advertiser-dashboard.ts`, `src/components/advertiser/quick-actions.tsx`, `recent-activity.tsx`, `funds-breakdown.tsx`, `tests/advertiser-dashboard.test.ts`, `README_STAGE_30.md`

## Files modified
`src/app/advertiser/page.tsx` only.

## Not changed
Backend, schema, API clients, campaign creation, funding, approval, spending, cancellation and refund logic, balance card, navigation, other screens.

## Checks actually executed
| Check | Result |
|---|---|
| TypeScript syntax parse of all new/edited files | Passed, 0 syntax errors |
| New Vitest file | Written, **not run** |
| Typecheck, existing tests, lint, build, browser, responsive | **Not run** |

## Known limitations
- Two extra read-only requests on the home screen (order history page 1, deposits page 1).
- "Net spend" appears in both the stat grid and "Where your money is"; kept to avoid removing existing content.
- The "money is held during review" wording relies on the existing cancel copy ("Your held funds are returned"); confirm with a real pending campaign.
- Order history is the first 10 events; a very busy account may show only recent ones, which is the intent.

## To verify on a real build
New advertiser (no campaigns, empty activity), advertiser with pending, active, paused and completed campaigns, one with a deposit and a refund, balance of zero, API failure on order history or deposits (error state, rest of page works), 320px width.

## Recommendation
Run Stage 25A, then verify Stages 26-30 together before Stage 31.
