# Boostora — Stage 32: Notification Centre Enhancement

## Status
Implemented, frontend only. **Not verified by typecheck, Vitest, lint, build or browser** (no dependency install possible here). Stage 25A gates remain outstanding; Stages 26–32 have not been verified together on a real build.

## Baseline found
- One shared screen, `src/app/earner/notifications/page.tsx`, serves earners and advertisers (route `/earner/notifications` and `/advertiser/notifications`).
- API: `GET /api/notifications` (paged, `unread` filter, returns `unreadCount`), `PATCH /api/notifications/:id/read`, `POST /api/notifications/read-all`. A notification stores only `title`, `message`, `category`, `readAt`, `createdAt`. **It has no link or record id.**
- Categories actually created by the backend: ACCOUNT, CAMPAIGN, REFERRAL, SECURITY, SUPPORT, TASK, WALLET, WITHDRAWAL.
- Already present before this stage: unread tint and dot, per-category icons, relative time, All/Unread tabs, Read all, announcements, skeleton, empty and error states.

## What changed
1. **Grouping** under Today / Yesterday / Earlier by the viewer's local calendar day (not rolling 24 hours). Empty groups are hidden. Works with "Show more" because groups are rebuilt from the loaded list.
2. **Actions**: each notification gets one link to the matching screen (task history, wallet, withdrawals, referrals, support, security, profile for earners; campaigns, wallet, support, security, profile for advertisers). Opening it also marks the notification read. Unread items can still be tapped to mark them read; "Read all" is unchanged.
3. **Accessibility**: unread state is spoken ("Unread: …") and no longer relies on the green dot; timestamps are `<time>` elements with the full date on hover; each group has a heading; keyboard focus rings on the tap area and the link.
4. **Load-more failure** now shows an inline error under the list instead of failing silently.
5. Unread count stays in step with the nav badge from Stage 31 (no new requests).

## Deliberately not done
- **No deep links to a specific task, campaign, withdrawal or ticket.** Notifications carry no record id, so the link goes to the matching list or screen. Real deep links need a stored link/entity field on `Notification`, which is a schema change. Documented here for your approval, not made.
- Categories with no screen for that role link nowhere (for example CAMPAIGN for earners, WITHDRAWAL for advertisers) rather than guessing.
- No change to notification creation, delivery, read endpoints or the backend. Success toasts are left to Stage 33.

## Files created
`src/lib/notifications.ts`, `tests/notifications.test.ts`, `README_STAGE_32.md`

## Files modified
`src/app/earner/notifications/page.tsx` only (shared by both roles).

## Checks actually executed
| Check | Result |
|---|---|
| TypeScript syntax parse of the 3 new/edited files | Passed, 0 syntax errors |
| Ad-hoc Node run of the pure helpers (grouping incl. month boundary, bad dates, clock skew; destinations per role) | Passed |
| New Vitest file `tests/notifications.test.ts` | Written, **not run** |
| Typecheck, existing tests, lint, build, browser, responsive | **Not run** |

## Known limitations
- A DEPOSIT category is mapped for advertisers but the backend does not currently create one; harmless if unused.
- "Unread" tab: an item you open stays listed until the next reload (unchanged behaviour).
- Grouping uses the device clock and time zone.

## To verify on a real build
Zero, one and 40+ notifications; items either side of midnight; one of each category as earner and advertiser (link goes to a real screen, notification becomes read, nav badge drops); Read all; Unread tab; load-more with the network off; 320px width; screen reader announces "Unread".

## Recommendation
Run Stage 25A and verify Stages 26–32 together before Stage 33. Decide whether to approve a link/entity field on `Notification` for true deep links.
