# Stage 8 — Referrals & Social Accounts

Stage 8 endpoints and rules are defined in `STAGE_8_SCOPE.md`. Owner setup, rate decisions, admin review procedure, migration instructions, and acceptance walkthrough are in the repository-root `STAGE_8_OWNER_SETUP.md`.

After the Stage 7 baseline is configured, run `npm install`, `npx prisma generate`, and `npx prisma migrate deploy` from this directory. The migration adds a partial unique index preventing a platform+username from being pending/verified under more than one member. Review the migration SQL before production deployment.

Referral rate defaults are placeholders (10% earner reward, 5% advertiser deposit); confirm them in Admin → Settings before launch. Social verification is manual. `REQUIRE_VERIFIED_SOCIAL_ACCOUNT=false` is the default and should only be enabled after the review process is operational.
