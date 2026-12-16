# Boostora Stage 8 — Referrals & Social Account Management

## Referrals
- `GET  /api/referrals/validate/:code` (public) — is a code usable; returns referrer first name only.
- `GET  /api/referrals/me` — code, link, counts (Earner/Advertiser/active), commission totals by status.
- `GET  /api/referrals/me/history` — referred users (username, account type, status, date).
- `GET  /api/referrals/me/commissions?status=` — own commissions.
- `GET  /api/referrals/admin/commissions?status=PENDING` — admin queue.
- `PATCH /api/referrals/admin/commissions/:id` — `{ "action": "PAY" | "CANCEL", "note": "..." }`.

Rules
- Registration with an unknown or inactive referral code is rejected (422), not silently ignored.
- User + `Referral` row are created in one transaction. `Referral.referredUserId` is unique: one referrer per user, ever. A new account cannot refer itself.
- Commission is recorded as `PENDING` inside the same transaction as the earning event:
  - Earner: when an admin approves a referred user's task (percentage of the task reward).
  - Advertiser: when an admin records a manual deposit for a referred advertiser (percentage of the deposit).
- `(source, sourceEntityId)` is unique, so one event can never create two commissions.
- Paying a commission is admin-only, guarded so it can only happen once, and writes a `REFERRAL_REWARD` ledger credit (`REFCOM-<id>`).
- Rates (integer basis points, rounded down) come from env: `REFERRAL_EARNER_COMMISSION_BPS` (default 1000 = 10%), `REFERRAL_ADVERTISER_COMMISSION_BPS` (default 500 = 5%). **These defaults are placeholders awaiting your decision.**

## Social accounts (Earner)
- `GET /api/social-accounts`, `POST /api/social-accounts`, `PATCH /api/social-accounts/:id`, `POST /api/social-accounts/:id/resubmit`, `DELETE /api/social-accounts/:id`, `GET /api/social-accounts/eligibility`.
- Admin: `GET /api/social-accounts/admin?status=PENDING`, `PATCH /api/social-accounts/admin/:id/review` with `{ "decision": "VERIFY" | "REJECT", "reason": "..." }` (reason required to reject).
- Usernames stored lowercase without `@`. Max 10 accounts per earner. A platform+username already PENDING/VERIFIED under another member is refused.
- Verified accounts cannot be edited (remove and re-add). Editing or resubmitting a rejected account returns it to PENDING; max 3 submissions per account.
- "Verified" means an admin reviewed it by hand. No social-platform API is used.
- `REQUIRE_VERIFIED_SOCIAL_ACCOUNT=true` makes task submission require a VERIFIED account on the task's platform (default `false`).

## Stage 8 hardening and delivery notes
- Registration, referral validation, commission recording, commission payment, social account submission/review, and task-platform eligibility are implemented in the existing routes and services.
- Public referral validation and registration use the shared PostgreSQL-backed rate limiter.
- Commission payment locks the referrer's user row and performs the guarded status transition and wallet credit in one transaction.
- Social account creation serializes the per-user ten-account limit. A PostgreSQL partial unique index prevents cross-user duplicate platform+username claims while PENDING or VERIFIED; rejected accounts release the identity.
- Social account edits and resubmissions use guarded status transitions to avoid racing an administrator review.
- Added `202612140007_stage8_referrals_social/migration.sql`; it checks for duplicate active claims before creating the partial unique index.
- Added advertiser referral navigation and an advertiser referral dashboard. Referral notifications now route correctly for advertisers.

## Not done / not verified
- Full backend/frontend compilation, Vitest, Prisma validation/generation, PostgreSQL migration application, database concurrency tests, and browser end-to-end acceptance remain environment-dependent and are not claimed as passed.
- Referral commission reversal after a qualifying task reward is reversed is not implemented because the current application has no task-reward reversal workflow. A future reversal workflow must include a corresponding auditable referral-ledger reversal.
- The default commission rates (10% earner / 5% advertiser) are placeholders awaiting owner approval. `REQUIRE_VERIFIED_SOCIAL_ACCOUNT` remains false by default and should be enabled only after manual review operations are ready.
- No external social-platform API is used; verification is manual by an administrator.
