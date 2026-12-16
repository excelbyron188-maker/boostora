# Boostora — Stage 32B: Notification deep links (approved schema change)

Follow-up to `README_STAGE_32.md` (not overwritten). You approved the optional link field that Stage 32 left as a proposal.

## Status
Implemented. **Not verified by typecheck, Vitest, lint, build, browser or a database** (no npm access and no PostgreSQL here). The schema change has **not** been applied or tested against any database.

## Why it is needed
A notification stored only title, message and category, so it could not point at one campaign or ticket. Stage 32 could only link to list screens.

## The change (additive, backward compatible)
- `Notification` gains two **nullable** columns: `entityType`, `entityId`. No defaults, no backfill, no index; existing rows stay null and keep the Stage 32 category links.
- No URL is stored. The frontend builds a fixed path from the type and id, and only after the id matches `^[A-Za-z0-9_-]{1,64}$`.
- Only two record types, because only they have a detail screen: `Campaign` (advertiser only) and `SupportTicket` (both roles).
- `GET /api/notifications` already returned whole rows, so the new fields appear with no route change. No endpoint added, renamed or removed; response shape only gains two optional fields.

## Dependencies checked
`notify()` (optional new properties; the 23 existing callers are unaffected), `GET /api/notifications` (passes through), `AppNotification` type (two optional fields), the notifications screen. Nothing else reads the table's columns.

## Callers updated (property added to the notification object; nothing else touched)
- `support.routes.ts`: staff reply, ticket resolved/closed → `SupportTicket`.
- `campaigns.routes.ts`: submitted (create), submitted (draft), quantity increased, refund request received → `Campaign`.
- `admin-campaigns.routes.ts`: approved, rejected → `Campaign`.

**Not updated, on purpose:** `campaign-funds.ts` (completed, funds returned), `campaign-lifecycle.ts` (pause/resume/cancel…), and the refund approve/decline notification. Those sit in the core money-handling services and I did not want to edit them in a notification change. They keep the category link ("View campaigns"). Say if you want them done as a separate small step.

**Financial logic:** none changed. The edits in `campaigns.routes.ts` and `admin-campaigns.routes.ts` only add two properties to the object passed to `notify()`; fund holds, refunds, approvals and ledger writes are untouched.

## Database steps (yours to run; nothing has been applied)
1. The project still has **no Prisma migrations directory** (Stage 25A blocker). Do not hand-add a lone migration. When 25A creates the baseline from `schema.prisma`, these two columns are included automatically.
2. For a database that already exists, `prisma/manual/stage32_notification_entity.sql` holds the two-column `ALTER TABLE` and the rollback.
3. Test on a disposable PostgreSQL 16 first, then back up before touching a real database. Run `prisma generate` after pulling the schema, or the backend will not typecheck.
4. Rollback: drop the two columns. The app treats missing pointers as "use the category link", so rolling back the database does not break the frontend.
5. Deploy order: database columns first, then backend, then frontend. A new frontend against an old backend is also safe (fields simply absent).

## Files created
`boostora-api/prisma/manual/stage32_notification_entity.sql`, `boostora-api/tests/notification-entity.test.ts`, `README_STAGE_32B.md`

## Files modified
`boostora-api/prisma/schema.prisma`, `src/services/notifications.ts`, `src/routes/support.routes.ts`, `src/routes/campaigns.routes.ts`, `src/routes/admin-campaigns.routes.ts`; `boostora-web/src/lib/earner-api.ts`, `src/lib/notifications.ts` (adds `resolveDestination`), `src/app/earner/notifications/page.tsx` (uses it), `tests/notifications.test.ts`

## Checks actually executed
| Check | Result |
|---|---|
| TypeScript syntax parse of the 9 new/edited TS files | Passed, 0 syntax errors |
| Ad-hoc Node run of `resolveDestination` (exact record, role limits, fallback, unsafe ids) | Passed |
| Vitest: new backend `notification-entity.test.ts`, extended web `notifications.test.ts` | Written, **not run** |
| `prisma validate` / `generate`, migration, typecheck, existing tests, build, browser | **Not run** |

## Known limitations
- Needs `prisma generate` before the API compiles. Until the columns exist in the database, creating a notification **will fail** on the new properties, so apply the SQL before deploying the backend.
- Notifications created before this change have no pointer and keep category links.
- Earner-side notifications about tasks and withdrawals still link to list screens (no detail screen keyed by a notification-friendly id was confirmed).

## To verify on a real build
Apply SQL to a disposable DB; submit a campaign, approve it as admin, reply to a ticket as staff, and check each notification opens the right record for the right role; an older notification still opens its category screen; rollback SQL then confirm the app still loads.

## Recommendation
Stage 25A next (baseline migration will include these columns), then verify Stages 26–32B together before Stage 33.
