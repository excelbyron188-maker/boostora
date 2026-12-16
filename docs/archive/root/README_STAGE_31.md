# Boostora — Stage 31: Navigation Experience Refinement

## Status
Implemented, frontend only. **Not verified by typecheck, Vitest, lint, build or browser** (no dependency install possible here). Stage 25A gates remain outstanding, and Stages 26–31 have still not been verified together on a real build.

## Baseline found
- Earner and advertiser: five-item `BottomNav` driven by `EARNER_NAV` / `ADVERTISER_NAV` (`src/lib/nav.ts`); notifications live under the Profile item via `also`.
- Admin: fixed sidebar (desktop) and the same list in a drawer (mobile), grouped, with a header bell that polled `/api/admin/overview` every 60 s. Avatar plus a bare sign-out icon. No breadcrumbs.
- The earner/advertiser bell fetched `/api/notifications/unread-count` on its own, once per page that rendered it.

## What changed
1. **Shared unread count** (`unread-provider.tsx`, used by `MobileShell`): one fetch of the existing unread-count endpoint, refreshed every 90 s while the tab is visible and when it becomes visible again. The bell and the bottom navigation read the same number. The notifications page updates it from the list response it already loads, and re-checks after a single item is marked read.
2. **Bottom navigation**: unread badge on the Profile item (where Notifications lives), "99+" cap, spoken label ("3 unread notifications"), 52px minimum tap target, visible keyboard focus, pressed feedback. Same five items, same order, same routes, safe-area padding kept. Active-state logic moved to a tested helper with identical behaviour.
3. **Admin sidebar badges** from fields `/overview` already returns: Task review, Fraud flags, Campaigns (pending approval), Refund requests, Withdrawals. Shown only when above zero. The header bell total is unchanged (four decision queues; fraud flags are not added).
4. **Admin polling** now pauses while the tab is hidden and refreshes on return. One request feeds both the sidebar and the bell.
5. **Admin account menu** replaces the bare avatar and sign-out icon: name, email, link to Overview, Sign out. Closes on Escape, outside click and navigation. Admin accounts have no profile screen, so none is linked.
6. **Breadcrumbs** on two-level-deep admin screens only (Admin → Users → User details; Campaign details; Ticket details; Submission details; Task review → Fraud flags; Campaigns → Refund requests). Top-level screens and all earner/advertiser screens show none.
7. **Accessibility**: "Skip to content" link and focusable `<main id="main">` in both shells; focus rings on admin sidebar links, bell and menu; badges never rely on colour alone.

## Deliberately not done
- **No badge for support tickets or social accounts.** `/overview` does not return them; the analytics endpoint does but is heavy, and the directive says no new endpoints without need. Needs a decision (a small count endpoint, or accept the heavier call).
- **No profile dropdown on earner/advertiser.** On the phone shell, Profile, Security, Notifications and Support are already reached through the Profile item and its screen; a dropdown would add a second route to the same places on a 430px layout. Say if you want one.
- No route renamed, removed or redirected. No backend, schema, API client, financial or authentication change.

## Files created
`src/lib/nav-helpers.ts`, `src/components/layout/unread-provider.tsx`, `src/components/layout/breadcrumbs.tsx`, `tests/nav-helpers.test.ts`, `README_STAGE_31.md`

## Files modified
`src/lib/nav.ts` (optional `badge` field on the two Profile items), `src/components/layout/bottom-nav.tsx`, `mobile-shell.tsx`, `admin-shell.tsx`, `src/components/earner/bell.tsx`, `src/app/earner/notifications/page.tsx` (shared by both roles; three small additions)

## Checks actually executed
| Check | Result |
|---|---|
| TypeScript syntax parse of all 10 new/edited files | Passed, 0 syntax errors |
| Ad-hoc Node run of the pure helpers (badge format, active route, breadcrumbs, admin counts) | Passed |
| New Vitest file `tests/nav-helpers.test.ts` | Written, **not run** (it also imports `lib/nav.ts`, which needs `lucide-react` installed) |
| Typecheck, existing tests, lint, build, browser, responsive | **Not run** |

## Known limitations
- The admin sidebar counts are up to 60 s old; the mobile unread count up to 90 s old (plus an immediate refresh after reading a notification).
- A long label plus a count in the 260px sidebar was not visually checked; "Refund requests" and "Social accounts" are the longest.
- The account menu is hand-built (no Radix dropdown package is installed) with Escape/outside-click and `aria` roles, but arrow-key movement between its two items is not implemented.
- Breadcrumb leaf labels are generic ("User details") because the shell does not know the record name.

## To verify on a real build
Zero unread (no badge), 1, 99 and 120 unread; mark one and all as read and watch the nav badge; Profile highlighted on Notifications/Support/Security; 320px width and a notched iPhone; admin with all queues empty and with large counts; admin drawer on a phone; breadcrumb links on each detail screen; keyboard: Tab to skip link, account menu with Escape; tab hidden then shown.

## Recommendation
Run Stage 25A and verify Stages 26–31 together before Stage 32.
