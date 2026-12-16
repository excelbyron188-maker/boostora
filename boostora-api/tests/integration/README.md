# Boostora PostgreSQL integration tests

These tests exercise money and campaign flows against a real PostgreSQL database. They are **not** unit tests and must never point at production.

## 1. Create a separate Neon test branch

1. In Neon, create a branch dedicated to Boostora integration tests (for example `boostora-integration`).
2. Copy that branch's PostgreSQL connection string. Use the direct connection string if your Neon project requires it for migrations.
3. Keep the production `DATABASE_URL` separate. The runner refuses an exact match with `DATABASE_URL` and refuses URLs whose host/path look like production.
4. The suite truncates every table in the selected test database before each test. It preserves only Prisma's `_prisma_migrations` table.

## 2. Run

From `Boostora_Stage_24/boostora-api`:

```bash
TEST_DATABASE_URL="postgresql://...your-separate-neon-test-branch..." \
BOOSTORA_ALLOW_TEST_DB_RESET=YES \
npm run test:integration
```

PowerShell:

```powershell
$env:TEST_DATABASE_URL = "postgresql://...your-separate-neon-test-branch..."
$env:BOOSTORA_ALLOW_TEST_DB_RESET = "YES"
npm run test:integration
```

The runner first executes `prisma migrate deploy` against `TEST_DATABASE_URL`, then runs only `tests/integration/**/*.test.ts`. The integration setup truncates test tables between tests so each test starts with a clean database.

## 3. What is covered

- Concurrent withdrawal reservations against one wallet balance.
- Duplicate Korapay deposit webhook delivery (one ledger credit).
- Payout creation accepted by Korapay followed by a verification 404 (reservation stays in PROCESSING).
- Late verified payout success after a prior FAILED status (one debit, idempotent repeated webhook).
- Same-admin manual-deposit decision refusal.
- Advertiser deposit-hold enforcement.
- Banned advertiser cannot initiate a payout.
- Stuck payout can be safely marked not sent only after provider verification returns 404 and the grace period elapsed.
- Referral commission is created only for approved campaign spend.
- Pause/resume/stop refund totals do not exceed total campaign funding.
- Restricted advertiser cannot create a campaign.

Provider responses are mocked; the database, transactions, unique constraints, locks, ledger writes and service logic are real. These tests do not send real money or call Korapay.
