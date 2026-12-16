# Boostora Stage 7 — owner setup (wallets and withdrawals)

This guide covers configuration and acceptance testing. Do not edit application source code just to add private credentials.

## 1. Generate and preserve the encryption key

The backend uses AES-256-GCM for bank account numbers and administrator TOTP secrets. Generate a random 32-byte key once:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Set the output as `BANK_ENCRYPTION_KEY` in the backend's private environment settings (for example Render → Boostora API → Environment). It must be exactly 64 hexadecimal characters.

**Back this key up in a secure password manager or secret manager.** If it is lost, encrypted bank account numbers and encrypted admin 2FA secrets cannot be decrypted. Do not rotate it without first planning and performing a database re-encryption migration. Never put it in the frontend, GitHub, screenshots, email or this chat.

## 2. Configure Korapay in test mode

Use the Korapay Dashboard's test API credentials. In the backend environment:

```env
PAYMENT_PROVIDER=korapay
PAYOUT_PROVIDER=korapay
KORAPAY_MODE=test
KORAPAY_SECRET_KEY=sk_test_your_test_secret
KORAPAY_LIVE_ENABLED=false
API_URL=https://your-public-api-host
```

The exact key prefix is validated by the backend. Do not use a live key for the initial acceptance test. Configure the Korapay webhook to:

```text
https://your-public-api-host/api/webhooks/korapay
```

Korapay credentials belong to the backend only. The frontend does not need a Korapay secret or private key.

## 3. Confirm the minimum withdrawal setting

The default minimum is ₦5,000 (`MIN_WITHDRAWAL_KOBO=500000`). The administrator platform settings can override it. Amounts are stored as integer kobo; ₦1 = 100 kobo. The API caps individual wallet operations at ₦20,000,000 to stay within the existing Prisma/PostgreSQL `Int` storage type.

## 4. Install, validate and deploy

Back up the Neon database first. From `boostora-api` run:

```bash
npm ci
npm run db:validate
npm run prisma:generate
npm run typecheck
npm test
npm run build
npm run db:deploy
```

This Stage 7 hardening pass does not add a new database migration. The deploy command applies any outstanding migrations from earlier stages. Use a separate Neon branch/database for testing; never test against production balances.

## 5. Run a safe sandbox acceptance test

Use a test advertiser, test earner, and test bank account accepted by the Korapay sandbox:

1. Sign in as the test earner and confirm email verification and active account status.
2. Open Wallet → Bank accounts. Resolve a sandbox beneficiary through Korapay, save it, and confirm the saved account only displays its last four digits.
3. Confirm that an unverified bank account cannot be selected as the default. Verify the account, then make it default.
4. Credit the test earner through controlled test rewards or the test ledger setup. Confirm pending task rewards do not count as spendable wallet funds.
5. Submit a withdrawal at or above the configured minimum with an `Idempotency-Key`. Repeat the same request/key and confirm it returns the original withdrawal rather than reserving funds twice.
6. Confirm a second withdrawal cannot spend already reserved funds. Confirm the bank account cannot be deleted while that withdrawal is pending, approved or processing.
7. As admin, review and approve the request. Initiate the Korapay sandbox payout. Confirm the request remains reserved until provider verification says paid or failed.
8. Confirm only a verified paid payout creates one completed withdrawal ledger debit. A failed payout releases the reservation; an ambiguous response stays processing/reserved and must be reconciled, never blindly retried.
9. Confirm the earner receives in-app status notifications and the admin audit log records the payout actions.
10. Test a manual advertiser deposit only after independently confirming the matching test bank transfer. Reusing the same external reference must return a duplicate-reference conflict.

## 6. Live-money activation

Keep `KORAPAY_MODE=test` and `KORAPAY_LIVE_ENABLED=false` until the complete Korapay sandbox acceptance has passed and the provider has approved your account for live use. Live payouts require both a matching `sk_live_...` key and the explicit `KORAPAY_LIVE_ENABLED=true` setting. Enable this only in the backend environment after operational sign-off.

## Security reminders

- Never ask an earner to send a bank PIN, OTP, card PIN or internet banking password.
- Never store raw bank account numbers in application logs or frontend state after saving.
- Full bank details are sensitive; every admin reveal is audited.
- Do not credit manual deposits based only on a user-uploaded receipt; verify cleared funds in the actual bank account first.
- Do not use production accounts or balances for acceptance testing.
