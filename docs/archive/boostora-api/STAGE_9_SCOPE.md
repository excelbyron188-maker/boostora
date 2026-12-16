# Boostora Stage 9 — Notifications, Support & Stage 7 Fixes

## Notifications (any signed-in user, own records only)
- `GET /api/notifications?unread=true&category=TASK&page=1` (includes `unreadCount`)
- `GET /api/notifications/unread-count`
- `PATCH /api/notifications/:id/read`, `POST /api/notifications/read-all`
- Categories: TASK, WALLET, WITHDRAWAL, CAMPAIGN, REFERRAL, ACCOUNT, SECURITY, SUPPORT, SYSTEM.
- Created (in the same database transaction as the event) for: task submitted/approved/rejected, withdrawal status changes, manual deposit, referral commission paid/cancelled, social account verified/rejected, support replies/resolution, campaign submitted/paused/resumed/cancelled, and sign-in (SECURITY).
- Not yet produced because the underlying features do not exist: campaign approved/rejected/completed (admin campaign approval, Stage 12), deposit confirmed by a payment provider (Stage 24). Email delivery remains deferred.

## Announcements
- `GET /api/announcements` (active, for the user's account type)
- Admin: `GET/POST /api/announcements/admin`, `PATCH /api/announcements/admin/:id` (`isActive`, text, `expiresAt`).
- Shown to users when they fetch; announcements are not copied into each user's notifications.

## Support
- Public: `GET /api/support/contact` (from `SUPPORT_*` env vars), `GET /api/support/faqs?category=`, `POST /api/support/contact-requests` (5/hour per IP).
- Member tickets (Earner/Advertiser): `POST/GET /api/support/tickets`, `GET /api/support/tickets/:id`, `POST /api/support/tickets/:id/messages`, `POST /api/support/tickets/:id/close`. Max 5 open tickets, 200 messages per ticket. A user reply reopens a resolved ticket.
- Admin: `GET /api/support/admin/tickets?status=`, `GET /api/support/admin/tickets/:id`, `POST .../messages` (sets AWAITING_USER, notifies user), `PATCH .../status`; contact requests list and mark handled; FAQ create/update/delete/list.
- Ticket statuses: OPEN, IN_PROGRESS, AWAITING_USER, RESOLVED, CLOSED.

## Stage 7 issues fixed
1. **Bank numbers encrypted** with AES-256-GCM (`BANK_ENCRYPTION_KEY`, required). Responses show last 4 digits only. Admin can view the full number per withdrawal via `GET /api/financial/admin/withdrawals/:id/bank-details` (audit-logged). The first saved account is now the default automatically, and adding a non-default account no longer clears the default.
2. **Concurrent withdrawals**: the user's row is locked inside the withdrawal transaction, so two simultaneous requests cannot both pass the balance check. Admin status changes are guarded against two admins acting at once.
3. **References and idempotency**: references use `crypto.randomBytes`; `POST /api/financial/withdrawals` accepts an `Idempotency-Key` header (retry returns the original). Manual deposits cannot credit the same external reference twice. Withdrawals are rate limited.
4. **Suspension takes effect immediately**: every request re-checks the account in the database.
5. **Wallet summary** now returns `availableBalanceKobo` after reserved withdrawals (plus `ledgerBalanceKobo`, `reservedKobo`).
6. **Admin withdrawal PATCH** response is no longer nested twice. Rejecting or failing a withdrawal now requires a note.
7. **Tasks**: `requiredQuantity` is enforced as the number of spots (pending + approved hold a spot, rejected release it; the task becomes COMPLETED when filled); optional `expiresAt`; the same proof link/file cannot be reused by another user on a task; submission is concurrency-safe; task list shows `spotsLeft`.
8. **Folder renamed** to `boostora-api`.

Also: in-memory rate limits on login (10/15 min), register, referral code check, contact form, withdrawals. `trust proxy` is enabled in production. Added `npm run admin:create` and `npm run user:activate` (development) because email verification is not built yet.

## Not done / not verified
- **Not compiled or run**: dependencies could not be installed where this was built. Verified only: syntax check, plus executed checks of commission math, normalization, code generation, AES-GCM encrypt/decrypt/tamper detection, and the rate limiter. Nothing has run against PostgreSQL.
- No migration files yet. Run `npx prisma migrate dev --name stage9_support_and_fixes` (the schema changed since Stage 7, so create the database fresh if you already made one).
- Rate limits are per server process (fine for one PM2 instance).
- Proof-reuse checks catch identical links/file keys only; there is no image similarity detection.
- Still missing from the earlier status report: email verification/reset, campaign pricing/approval/funding, refunds, file uploads, user management admin, frontend, automated tests.
- If `BANK_ENCRYPTION_KEY` is lost, saved bank numbers cannot be recovered. Back it up separately from the database.
