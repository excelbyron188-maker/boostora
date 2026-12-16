# Boostora Phase 3 — implementation notes

## Owner decision applied

Withdrawals and Korapay payouts remain **single-admin** actions. The same administrator may approve a withdrawal and initiate its payout, regardless of amount. The implementation records `approvedById` and `payoutInitiatedById` separately for auditability but does not enforce a different-admin rule. Manual deposits are different: every manual deposit request, regardless of amount, must be decided by a different administrator.

## Implemented in this checkpoint

### H4 — administrator controls

- `ADMIN_2FA_REQUIRED` now defaults to `true`; production startup refuses `false` unless `ALLOW_ADMIN_WITHOUT_2FA=true` is explicitly set. The emergency override logs a warning immediately and every minute.
- First-admin bootstrap is kept possible: password login can create a session for an unenrolled admin, but `requireRole` blocks all other admin APIs until TOTP is enabled. The `/api/auth/admin/2fa/*` enrolment/status routes remain accessible to the admin, and the settings page opens on the security tab first.
- Manual deposits are now request/decision workflows. The request does not credit a wallet. A different admin must approve it; the approval credits a deterministic `MANUAL_DEP_<externalReference>` ledger entry inside the same transaction.
- Manual deposits have a configurable maximum and an audit trail. Pending requests are listed on the admin Transactions page.
- Current-password step-up is required for admin withdrawal approval, payout initiation, mark-not-sent, deposit mismatch resolution, manual-deposit request/decision and referral commission actions. Attempts are rate-limited per admin.
- `approvedById` and `payoutInitiatedById` retain the separate withdrawal actors without enforcing two-admin withdrawal approval.
- Large deposit/payout, manual-deposit request, backup-code login and late-success payout alerts notify active admins and queue a `SUPPORT_EMAIL` outbox message when configured.

### H3 — advertiser holds and referrals

- Advertiser withdrawal availability subtracts completed deposits from the configured recent-deposit window. Spending does not reduce the held-deposit sum. Earner withdrawals are unchanged.
- The locked withdrawal route uses `getAdvertiserWithdrawableKobo`; wallet summary returns held amount, next release date and withdrawable balance. The advertiser wallet and withdrawal screen display/use the withdrawable amount.
- Advertiser referral commission is now created only from an approved campaign engagement, using `campaign.unitPriceKobo`. Deposit-based commissions are blocked in the commission service; manual deposits and Korapay deposits no longer create them.
- The migration cancels pending historical `ADVERTISER_DEPOSIT` commissions and preserves their prior state/note in `ReferralCommissionCancellationBackup` for rollback.
- Sign-up IP is stored; same-IP referrals are allowed but flagged. The admin commission list shows the warning and payment requires a review note.
- Referral commission is capped per referrer per UTC day using a transaction-scoped PostgreSQL advisory lock.
- Pricing-rule creation/update and referral-rate setting changes reject loss-making margins after both referral commissions.

### M3 — account takeover protection

- Bank account names are normalized (titles, punctuation, diacritics and hyphens) and checked against the user's first/last-name tokens. Mismatches are saved but cannot receive withdrawals; admins can override with a note and audit entry.
- Existing bank accounts are checked on listing and again at withdrawal time, so the migration's safe default does not silently trust an old mismatch.
- New bank accounts have a configurable cooling-off period; password changes/resets create a configurable withdrawal hold.
- Adding a bank account and requesting a withdrawal require the user's current password with a per-user attempt limit. An idempotent withdrawal replay is returned before password re-check.
- Bank add/remove/default changes create in-app/email notifications. The admin withdrawal list shows first-withdrawal, new-bank-age, password-change and name-mismatch badges. First withdrawals require a review note.

## Files changed

- `boostora-api/prisma/schema.prisma`
- `boostora-api/prisma/migrations/202612150002_phase3_admin_controls/migration.sql`
- `boostora-api/src/config/env.ts`
- `boostora-api/src/lib/account-rules.ts`
- `boostora-api/src/lib/prod-checks.ts`
- `boostora-api/src/middleware/admin-step-up.ts` (new)
- `boostora-api/src/middleware/user-step-up.ts` (new)
- `boostora-api/src/lib/bank-name-rules.ts` (new re-export for the pure matcher)
- `boostora-api/src/routes/auth.routes.ts`
- `boostora-api/src/routes/admin-system.routes.ts`
- `boostora-api/src/routes/financial.routes.ts`
- `boostora-api/src/routes/wallet.routes.ts`
- `boostora-api/src/routes/pricing.routes.ts`
- `boostora-api/src/routes/referrals.routes.ts`
- `boostora-api/src/services/campaign-funds.ts`
- `boostora-api/src/services/financial.ts`
- `boostora-api/src/services/korapay-payouts.ts`
- `boostora-api/src/services/korapay-deposits.ts`
- `boostora-api/src/services/notifications.ts`
- `boostora-api/src/services/referrals.ts`
- `boostora-api/src/services/settings.ts`
- `boostora-api/tests/account-rules.test.ts`
- `boostora-api/tests/financial-service.integration.test.ts`
- `boostora-api/tests/phase3-financial.integration.test.ts` (new; gated by `TEST_DATABASE_URL`)
- `boostora-api/tests/referrals-social-rules.test.ts`
- `boostora-api/tests/security.test.ts`
- `boostora-api/tests/referrals-social-rules.test.ts`
- `boostora-web/src/app/admin/settings/page.tsx`
- `boostora-web/src/app/admin/transactions/page.tsx`
- `boostora-web/src/app/admin/withdrawals/page.tsx`
- `boostora-web/src/app/admin/referrals/page.tsx`
- `boostora-web/src/app/advertiser/wallet/page.tsx`
- `boostora-web/src/app/advertiser/wallet/withdrawals/page.tsx`
- `boostora-web/src/app/advertiser/wallet/bank-accounts/page.tsx`
- `boostora-web/src/app/earner/wallet/withdrawals/page.tsx`
- `boostora-web/src/app/earner/wallet/bank-accounts/page.tsx`
- `boostora-web/src/components/admin/manual-deposit.tsx`
- `boostora-web/src/components/ui/dialog.tsx`
- `boostora-web/src/components/admin/korapay-deposit-monitor.tsx`
- `boostora-web/src/lib/admin-api.ts`
- `boostora-web/src/lib/admin-rules.ts`
- `boostora-web/src/lib/earner-api.ts`
- `boostora-web/tests/admin-rules.test.ts`
- root `render.yaml`, `DEPLOYMENT.md`, and `boostora-api/.env.example`

## New/updated environment variables

| Variable | Default | Read by | Required in production? |
|---|---:|---|---|
| `ADMIN_2FA_REQUIRED` | `true` | `config/env.ts`, `middleware/auth.ts`, production checks | Yes; must remain true unless emergency override |
| `ALLOW_ADMIN_WITHOUT_2FA` | `false` | `config/env.ts`, `lib/prod-checks.ts` | No; emergency-only |
| `ADVERTISER_DEPOSIT_HOLD_DAYS` | `14` | `config/env.ts`, `services/settings.ts`, `services/financial.ts` | No; default is safe |
| `EARNER_FIRST_WITHDRAWAL_REVIEW` | `true` | `config/env.ts`, `services/settings.ts`, `routes/financial.routes.ts` | No |
| `BANK_ACCOUNT_COOLDOWN_HOURS` | `48` | `config/env.ts`, `services/settings.ts`, `routes/financial.routes.ts` | No |
| `PASSWORD_CHANGE_WITHDRAWAL_HOLD_HOURS` | `24` | `config/env.ts`, `services/settings.ts`, `routes/financial.routes.ts` | No |
| `ADMIN_DUAL_APPROVAL_THRESHOLD_KOBO` | `5000000` | `config/env.ts`, `services/settings.ts`, large-payment alerts | No; used as the high-value alert threshold because withdrawal dual approval was removed by owner decision |
| `MANUAL_DEPOSIT_MAX_KOBO` | `100000000` | `config/env.ts`, `services/settings.ts`, `routes/financial.routes.ts` | No; default hard ceiling |
| `REFERRAL_MAX_COMMISSION_PER_DAY_KOBO` | `5000000` | `config/env.ts`, `services/settings.ts`, `services/referrals.ts` | No |
| `PAYOUT_NOT_FOUND_GRACE_HOURS` | `24` | existing Phase 1 setting; now exposed in `SETTING_DEFS` and Render | No |
| `SUPPORT_EMAIL` | empty | `services/notifications.ts` | No; alerts still go in-app to active admins |

All new numeric policy settings are admin-editable through the existing Platform Settings service. No new package dependency was added.

## Migration

- `202612150002_phase3_admin_controls`: adds `ManualDepositRequest`, `ManualDepositRequestStatus`, `BankNameMatchStatus`, `CommissionSource.ADVERTISER_SPEND`, `User.signupIp`, `Referral.flagged`, `BankAccount.nameMatchStatus`, withdrawal first-review/actor fields, and the referral commission cancellation backup table. It cancels pending advertiser-deposit commissions after backing up their prior status/note.
- Rollback: restore each commission from `ReferralCommissionCancellationBackup` (`status = previousStatus`, `note = previousNote`) before dropping that backup table. PostgreSQL enum values cannot be safely removed in-place; leave `ADVERTISER_SPEND` unused if rolling back. Export and resolve any manual deposit requests/linked ledger rows before dropping `ManualDepositRequest`. The new nullable/boolean columns can be retained safely or dropped only after confirming they are unused. Do not run a destructive rollback on production without a database backup.

## Tests added/updated

- `tests/account-rules.test.ts`: bank-name normalization, advertiser hold math/date window, bank/password cooldown boundaries, referral daily cap, pricing margin and manual-deposit different-admin rule.
- `tests/security.test.ts`: production refuses admin 2FA off unless emergency override is explicitly enabled.
- `tests/phase3-financial.integration.test.ts`: gated DB integration for advertiser deposit holds, manual-deposit different-admin/idempotent ledger flow, spend commission on approved engagements, same-IP warning and no commission on deposits.
- `tests/admin-rules.test.ts`: aligns withdrawal UI rules with the current single-admin approve/reject flow and tests hour settings.
- Existing `financial-service.integration.test.ts`: uses an old deposit timestamp so its legacy withdrawable-balance assertion is outside the new 14-day hold window.

## Commands for owner verification

From `Boostora_Stage_24/boostora-api`:

```bash
npm ci
npx prisma validate
npx prisma generate
npm run typecheck
npm test
npm run build
```

For the gated Phase 3 integration test, use a **separate non-production Neon branch** with the current migration history applied. After Phase 2's missing `0_init/migration.sql` issue is resolved:

```bash
DATABASE_URL="$TEST_DATABASE_URL" npx prisma migrate deploy
TEST_DATABASE_URL="$TEST_DATABASE_URL" npx vitest run tests/phase3-financial.integration.test.ts
```

From `Boostora_Stage_24/boostora-web`:

```bash
npm ci
npm run typecheck
npm test
npm run build
```

From the repository root:

```bash
node scripts/qa-static.mjs
```

Expected once Phase 2 is fixed: Prisma validation/generation, API/web typechecks, tests and builds complete with exit code 0; static QA reports all checks passed. The current Phase 2 checkpoint still lacks `prisma/migrations/0_init/migration.sql`, so static QA's existing initial-migration check remains a known failure and a blank database must not be migrated yet.

## Verification status and remaining limitations

- I have not run Prisma validation/generation, Vitest, integration tests, API/web typechecks, or production builds. The package dependencies are not installed in this environment.
- No database migration, live Korapay payment, live payout, email send, Cloudinary operation or deployment was performed.
- The integration test requires a separate database branch and the Phase 2 migration baseline issue must be resolved first.
- Manual sandbox checks are listed in the assistant handover for this checkpoint; do not use production credentials for them.

## Manual sandbox checks before any live money

Use Korapay **test** credentials, a separate non-production Neon branch, test admin accounts and test advertiser/earner accounts.

1. **Admin 2FA bootstrap:** create the first admin; sign in with password while TOTP is not enrolled; confirm the settings page opens on Admin Security; enrol and confirm TOTP; confirm admin APIs are blocked before enrolment and work after enrolment. Test the emergency override only in a disposable staging process and confirm the warning repeats every minute.
2. **Manual deposit dual control:** admin A requests a small manual deposit; confirm advertiser wallet and ledger do not change; confirm admin B sees it; confirm admin A cannot approve or reject it; confirm admin B approval creates exactly one `MANUAL_DEP_<reference>` credit; replay the decision and confirm no second credit. Also test rejection releases no money because no credit was created.
3. **Manual deposit ceiling and step-up:** test just below and just above `MANUAL_DEPOSIT_MAX_KOBO`; test missing/wrong admin password and repeated password attempts.
4. **Single-admin withdrawals:** approve a withdrawal and initiate its payout with the same admin, including an amount above `ADMIN_DUAL_APPROVAL_THRESHOLD_KOBO`; confirm no second-admin gate appears. Confirm `approvedById` and `payoutInitiatedById` retain the actor IDs separately.
5. **Advertiser deposit hold:** deposit with Korapay test keys; confirm the full completed deposit amount is held for the configured window, and campaign spending does not reduce the held-deposit sum. Use a staging setting of `0` or old test ledger timestamps to check the release boundary. Confirm earner withdrawals are unaffected.
6. **Referral commission:** create a referred advertiser and campaign; confirm no commission on deposit; reject an engagement and confirm no advertiser-spend commission; approve an engagement and confirm exactly `floor(unitPriceKobo * bps / 10000)` pending commission; approve multiple engagements near the daily cap and confirm the total generated does not exceed the cap. Use same sign-up IPs and confirm the admin warning and required payment note.
7. **Pricing margin:** try creating/updating a pricing rule whose unit price cannot cover earner reward plus both commissions; confirm the API rejects it. Increase commission rates so an existing rule becomes loss-making; confirm the settings save is rejected.
8. **Bank name match:** add a bank account with a matching account name, then a deliberately mismatching account name; confirm mismatch is saved but cannot be selected for withdrawal. Confirm an admin can override only with a note and that the audit entry exists.
9. **Cooling-off and password hold:** add a new bank account and confirm withdrawals are blocked until `BANK_ACCOUNT_COOLDOWN_HOURS` expires. Change/reset a password and confirm withdrawals are blocked until `PASSWORD_CHANGE_WITHDRAWAL_HOLD_HOURS` expires. In staging only, temporarily reduce the settings to `0` to test the exact boundary without waiting.
10. **Password step-up:** test missing/wrong/current passwords for bank addition, withdrawal request, admin approval, payout, mark-not-sent, deposit mismatch resolution, manual-deposit request/decision and referral commission payment. Confirm rate limits apply and successful confirmation clears the failed-attempt bucket.
11. **Notifications:** verify in-app and email-outbox notifications for bank add/remove/default, withdrawal request, manual deposit request, high-value deposit/payout, backup-code sign-in and late-success payout. Set `SUPPORT_EMAIL` in staging and confirm a support-address outbox record is queued.
12. **Idempotency:** submit a withdrawal, then replay the same `Idempotency-Key` without `currentPassword`; confirm the original row is returned and no second reservation is created. Replay a manual-deposit decision and confirm no duplicate ledger credit.

Do not use live Korapay keys or production users for these checks. Do not enable the emergency 2FA override in production as part of testing.
