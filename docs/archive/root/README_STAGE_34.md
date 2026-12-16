# Boostora — Stage 34: Search, Filtering and Administrative Productivity

## Status
Implemented. **Partly verified.** Test files were run through a stand-in for Vitest, and the new search box was driven in a headless browser. Real Vitest, a full typecheck, lint, `next build`, a database and the styled application were **not** run (packages could not be installed). Stage 25A gates remain outstanding.

## Objective and starting point
Make administrators faster at finding records. Before this stage: Users, Advertisers, Campaigns, Tasks, Task review and Transactions (reference) already searched; the header box searched Users only; support tickets and withdrawals had no search.

## Implemented
1. **Admin-wide search** in the header: users and advertisers, campaigns, tasks, transactions (by reference), support tickets. Up to 5 per group plus "See all". Arrow keys, Enter, Escape, clear button, loading, no-result and partial-failure states. Enter with nothing picked searches Users, as before. A search icon opens it on phones (it was hidden there). Needs 2 characters, waits 350 ms, uses the existing admin-only endpoints. Results show no amounts or email addresses.
2. **Deep links**: Users, Campaigns, Tasks, Transactions and Support read the search from the URL.
3. **Fixed**: searching from the header while already on Users did nothing. Typing a second word in an admin search box could lose the space. Both fixed; search boxes gained a clear button.
4. **Ticket search** by subject or username on the Support screen, with an "All" status while searching.
5. **Sorting** on Campaigns and Advertisers, using parameters the API already accepted. Default order is unchanged.
6. **Withdrawals**: filter the loaded status list by username, reference, account or bank name. Display only.

## One backend change (additive)
`GET /api/support/admin/tickets` accepts optional `q` (2-100 characters). Without it, behaviour is as before. With `q` and no status, all statuses are searched. The response echoes `q`; the new frontend ignores ticket results without that echo, so an old API cannot pass off open tickets as matches. Message bodies are not searched. Same admin middleware and global rate limit. No new endpoint, schema change or financial logic change. **Deploy the API before the frontend.** Rollback: revert both; there is no data to undo.

## Sign-in lockout fixes (from Stage 23, added to this stage)
1. Username and email now share one limit of 10 failed sign-ins per account (before: 10 each).
2. The attempt is counted before the password check, so simultaneous guesses cannot all pass (before: 50 of 50 were checked in a test).
3. A successful password reset now ends the lockout.

Changed: `src/lib/login-throttle.ts`, `src/routes/auth.routes.ts`; new `tests/login-lockout.test.ts`. No schema, response or error-code change. The account is now looked up before the lock check. Side effect: someone who triggers a lock with a username and then tries an email could learn that both belong to one account. Counters are still in memory and reset on restart.

The real route was run before and after with Express, Prisma and bcrypt faked: 20 then 10 sequential guesses; 50 then 10 simultaneous; sign-in after reset 429 then 200. Not run against a live server.

## Files created
- `boostora-api/src/lib/ticket-search.ts`, `tests/ticket-search.test.ts`
- `boostora-web/src/lib/admin-search.ts`, `src/components/admin/global-search.tsx`, `tests/admin-search.test.ts`
- `README_STAGE_34.md`

## Files modified
- API: `src/routes/support.routes.ts`
- Web: `components/layout/admin-shell.tsx`, `components/admin/kit.tsx`, `lib/admin-api.ts`, `lib/admin-rules.ts`, and `app/admin/` pages for advertisers, campaigns, support, tasks, transactions, users, withdrawals

## Checks actually executed
| Check | Result |
|---|---|
| 24 of 25 test files, bundled with esbuild and run on a minimal Vitest stand-in (lucide icons stubbed) | All passed |
| `integrations.test.ts` | Not run: `dotenv` unavailable |
| Search box in headless Chromium, faked API, unstyled: debounce, keyboard, mouse, Escape, clear, blur, partial failure | 11 checks passed |
| `tsc` on the web app, before and after | Not conclusive: thousands of missing-package errors both times; the new message kinds are untyped-parameter errors in code that needs React types |
| Typecheck, real Vitest, lint, build, Prisma, database, API requests, visual and responsive checks | **Not run** |

## Known limitations
- User search matches one field at a time, so a full name such as "Ada Obi" finds nothing (existing API behaviour).
- Text searches are not indexed; acceptable at small scale, revisit as data grows.
- A task result opens the Tasks list filtered by title (there is no task detail screen).
- Social accounts, referrals, fraud flags and contact messages still have no text search.
- The withdrawals filter covers only the selected status; that endpoint is not paginated.
- On phones, Escape in the search may close the whole dialog. Not tested.

## To verify on a real build
Each result type opens the right record; a non-admin gets 403 on the ticket search; search from a phone at 320px with the keyboard open; header search while already on Users, Campaigns, Tasks, Transactions and Support; campaign sort on the "Needs approval" tab; filter withdrawals, then act on a filtered row and confirm it is the right one.

## Recommendation
Do Stage 25A before Stage 35. Stages 26-34 have never been built together.
