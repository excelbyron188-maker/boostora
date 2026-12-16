# Boostora — Stage 8 implementation report

Date: 2026-12-14

## Scope

The repository's `boostora-api/STAGE_8_SCOPE.md` defines Stage 8 as **Referrals & Social Account Management**. This delivery preserves the existing Next.js/Express/Prisma architecture and adds hardening to the existing implementation.

## Implemented

### Referrals
- Public referral-code validation returns only validity and the referrer's first name; inactive, unknown, and administrator-owned codes are not usable.
- Registration rejects unknown/inactive codes with HTTP 422 and creates the user and immutable `Referral` attribution in one database transaction.
- Referral dashboards, referral history, and paginated commissions are available to earners and advertisers.
- Referral links are built using URL-safe URL resolution.
- Invalid commission status filters return HTTP 400 rather than silently returning all statuses.
- Commission calculations use integer kobo and basis-point rates; rate values are captured on each commission.
- A commission is created in the same transaction as its source earning/deposit event and is unique by `(source, sourceEntityId)`.
- Admin payment/cancellation uses a guarded `PENDING` transition. Payment locks the referrer's user row, checks active status inside the transaction, and creates the unique `REFCOM-<id>` ledger credit in that same transaction.
- Referral and social-account review notifications use the shared preference-aware notification/email outbox service.
- Rate limits exist on public referral validation and registration, using the shared PostgreSQL-backed limiter.

### Social accounts
- Earner create/list/edit/resubmit/delete and eligibility endpoints are present.
- Usernames are normalized; accounts have a three-submission cap and a ten-account per-user cap.
- The ten-account cap is serialized by locking the member row during creation.
- Admin review supports verification and rejection with a required rejection reason and member notification.
- A partial PostgreSQL unique index now prevents the same platform/username being pending or verified under different users, including concurrent cross-user requests. Rejected accounts release the identity.
- Edit and resubmit operations use guarded status transitions to avoid overwriting a simultaneous administrator review.
- Task submission can optionally require a verified account on the task's exact platform.
- Both earner and advertiser navigation now expose the referral dashboard; advertiser referral notifications route to the advertiser dashboard.

## Database migration

Added `boostora-api/prisma/migrations/202612140007_stage8_referrals_social/migration.sql`. The current Prisma baseline schema already contains the Stage 8 referral/social tables and columns; this migration adds the missing database-level cross-user uniqueness guarantee. Before creating the index, it checks for duplicate pending/verified platform+username combinations and fails with an actionable message rather than changing or deleting user data.

## Owner decisions

- The current 10% earner and 5% advertiser referral rates are explicitly placeholders. Confirm or change them in **Admin → Settings** before launch.
- `REQUIRE_VERIFIED_SOCIAL_ACCOUNT` defaults to `false`. Enable it only after the manual review operation is staffed and tested.
- Social verification is manual; no social-platform API integration is claimed.

See `STAGE_8_OWNER_SETUP.md` for migration instructions, owner decisions, admin operating procedure, and acceptance walkthrough.

## Checks and limitations

The archive includes Stage 8 referral/social rule tests and an advertiser referral-notification routing test. The archive is prepared for dependency-backed validation. This environment previously could not install project dependencies from the package registry and has no PostgreSQL service. Consequently, a syntax parse and static QA are not substitutes for:

- Full backend and frontend TypeScript typechecks/builds.
- The complete Vitest suite.
- `prisma validate` and `prisma generate` using the project's pinned Prisma version.
- Applying the migration to PostgreSQL with existing Stage 7 data.
- PostgreSQL concurrency tests for cross-user social identity claims and commission double-payment.
- Browser walkthroughs with active earner, advertiser and admin accounts.

No third-party credentials are required for Stage 8. Referral commission reversal after a qualifying earning event is reversed is not implemented because the existing application has no task-reward reversal workflow; do not manually reverse a task reward without designing and testing the corresponding referral-ledger reversal together.

## Acceptance status

Stage 8 source implementation and migration artifact: **delivered**.

Full Stage 8 production acceptance: **not certified** until the database migration, full checks, and owner acceptance walkthrough pass.
