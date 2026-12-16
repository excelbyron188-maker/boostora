# Boostora Stage 8 — Owner setup

Stage 8 implements referrals and manual social-account verification. No third-party social-network API keys are needed: administrators review each profile themselves.

## 1. Apply the database migration

From `boostora-api`:

```bash
npm install
npx prisma generate
npx prisma migrate deploy
```

The Stage 8 migration adds a PostgreSQL partial unique index that ensures one platform/username can be pending or verified under only one Boostora member at a time. It first checks for existing duplicates and stops with an explicit error if it finds any. If it stops, review the duplicate rows in `SocialAccount` before retrying; do not drop the index or silently delete account records.

For a new local development database, follow the repository's baseline database setup first, then apply all additive migrations. Do not use `prisma db push` as a substitute for production migrations.

## 2. Confirm referral commission rates before launch

The current defaults are placeholders, not a business decision:

- `REFERRAL_EARNER_COMMISSION_BPS=1000` means 10% of an approved referred earner task reward.
- `REFERRAL_ADVERTISER_COMMISSION_BPS=500` means 5% of a referred advertiser deposit.

You can change both in the administrator **Settings** screen. Values are basis points (100 bps = 1%). The setting is captured on each new commission, so later rate changes do not alter existing commissions. Set these rates to the values Boostora has formally approved before production launch. A rate of `0` disables that commission category.

## 3. Decide whether social verification is mandatory

Backend environment variable:

```env
REQUIRE_VERIFIED_SOCIAL_ACCOUNT=false
```

- `false`: earners can submit tasks without a verified social account.
- `true`: the earner must have a VERIFIED account on the exact platform required by the task before submitting proof.

Start with `false` while administrators build a review process, then enable `true` only when the team can review new accounts promptly. This is a backend-only setting; restart/redeploy the API after changing it.

## 4. Admin operating procedure

1. Open **Admin → Social accounts**.
2. Open the submitted profile link and inspect the account manually.
3. Verify it only when the profile is the claimed account and meets Boostora's policy.
4. Reject with a clear reason when it does not; the reason is shown to the earner.
5. Open **Admin → Referrals** to review pending commissions.
6. Pay only eligible pending commissions. Payment credits the referrer's wallet once; cancellation is final for that commission.

Boostora does not query Instagram, Facebook, TikTok, YouTube, X, or music-platform APIs to establish ownership. “Verified” means a human administrator completed this review.

## 5. Security and operating notes

- Referral-code validation and registration use the shared PostgreSQL-backed rate limiter.
- Referral attribution is immutable: a referred user can have one referrer for the lifetime of the account.
- A commission is recorded in the same transaction as its qualifying earning/deposit event and is unique per source event.
- Commission payment and wallet credit are committed together and protected against repeat processing.
- Social account ownership uniqueness is enforced in PostgreSQL, including concurrent submissions from different users.
- Do not put credentials in the frontend, source control, or this chat. Stage 8 itself requires no new provider secret.

## 6. Acceptance walkthrough

Use test accounts and small test values:

1. Create an active earner and copy their referral code.
2. Register a second earner with that code; verify the code is attributed once and appears in the referrer's referral history.
3. Attempt to register with a random or inactive code; expect HTTP 422.
4. Submit a social account from the second earner; check it appears in the admin queue.
5. Verify it as admin; confirm the earner sees VERIFIED and, when enforcement is enabled, can submit only tasks on that platform.
6. Reject another test account with a reason; confirm the reason appears and the earner can edit/resubmit within the three-submission limit.
7. Approve a task for a referred earner or record a test advertiser deposit; confirm one pending commission is created.
8. Pay the commission as admin; confirm exactly one `REFERRAL_REWARD` ledger entry with reference `REFCOM-<commission-id>` appears.
9. Retry the pay request; expect HTTP 409 and no second wallet credit.
10. Try to register the same platform/username under another user while the first account is pending or verified; expect HTTP 409.

The repository report records which of these checks were executable in the build environment. PostgreSQL concurrency and UI walkthroughs still require the configured test environment.
