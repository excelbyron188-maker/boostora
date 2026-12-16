# Boostora — Stage 29: Earner Dashboard Enhancement

## Status
Implemented as additions to the existing earner home screen. **Not verified by typecheck, tests, build or browser** (no dependency install possible here). Stage 25A gates remain outstanding.

## What changed on `/earner`
1. **Greeting** — "Good morning/afternoon/evening, [First name]." with "Here's what's happening with your Boostora account." Name comes from the signed-in session; a missing name gives a plain "Good morning." Hours before 5am read "Good evening".
2. **Order** — greeting, announcement, balance card (unchanged), quick actions, getting-started card, social-account alert, in-progress notices, stat cards, available tasks, recent activity, announcements. All previous sections are kept.
3. **Quick actions** — Browse tasks, Earnings (wallet), Withdraw, Invite friends, each linking to its existing route. Withdraw shows as disabled with a reason ("Account under review" for restricted accounts, "Below the minimum" when the available balance is under the server-provided minimum) instead of leading to a dead end. The check only affects how the shortcut looks; the withdrawal screen and API still enforce the rules. Unknown values never block.
4. **In-progress notices** (from the wallet summary): submissions under review with the pending amount, stated as not withdrawable; a withdrawal waiting to be paid.
5. **Recent activity** — up to 6 items merged from the person's existing submissions (submitted, approved with reward credited, rejected) and wallet transactions other than task rewards (withdrawals, referral commissions, refunds, adjustments), newest first, with real amounts and status badges, linking to history or wallet. Task rewards are skipped because the approved submission already represents them (the backend creates the reward in the same step as approval). Loading, error with retry, and a first-time empty state with a Browse tasks button are covered.

## Deliberately not done
- **Earnings chart.** The API offers only paginated transaction lists, not reliable historical totals by period. Charting 20 rows would misrepresent earnings, so it is left for Stage 35 (needs an approved aggregate endpoint or enough data).
- **Recommendations** beyond the existing announcements.

## Files created
`src/lib/earner-dashboard.ts`, `src/components/earner/quick-actions.tsx`, `src/components/earner/recent-activity.tsx`, `tests/earner-dashboard.test.ts`, `README_STAGE_29.md`

## Files modified
`src/app/earner/page.tsx` only. The unused `Greeting` component is still exported from `account-panel.tsx` (left in place).

## Not changed
Backend, schema, API clients, task allocation, rewards, wallet and withdrawal logic, the balance card and its buttons, navigation, other earner screens.

## Checks actually executed
| Check | Result |
|---|---|
| TypeScript syntax parse of all new/edited files | Passed, 0 syntax errors |
| New Vitest file | Written, **not run** |
| Typecheck, existing tests, lint, build, browser, responsive | **Not run** |

## Known limitations
- Three extra requests on the earner home (recent transactions, recent submissions, bank accounts for onboarding). They are read-only and only the first page. If the Stage 29 load feels heavy, a single dashboard summary endpoint would be the clean fix (needs approval).
- The balance card still shows its own Withdraw button regardless of eligibility; the wallet screens enforce the rules. Say if you want that button to follow the same availability rule.
- Task titles in activity come from the submission history API; if a task was removed the item still shows its stored title.

## To verify on a real build
New account (empty state), account with pending submissions and a pending withdrawal, restricted account (Withdraw disabled with reason), balance below the minimum, API failure on transactions or history (error state with retry, rest of the page still works), 320px width.

## Recommendation
Run Stage 25A, then verify Stages 26-29 together before Stage 30.
