# Boostora — Stage 23: Security and Hardening

**Status of testing:** nothing here was run against a live server or database (no network, no `node_modules`, no PostgreSQL in the build environment). The pure logic added (login lockout, production-config checks) was compiled and checked with Node assertions and passed; everything else is unrun. Run `npm run typecheck && npm test` in `boostora-api`, and `npm run build` in `boostora-web`.

## Audit result: already in place (checked in the code, not changed)
- **Money concurrency:** withdrawals, campaign funding, stop/cancel and refunds take a per-user database row lock (`SELECT … FOR UPDATE`) inside a transaction, so simultaneous requests cannot both pass a balance check. Task slot counts take a task row lock.
- **No double credit:** task rewards, commissions, deposits and refunds use unique ledger references; reviews, withdrawals and refunds are claimed with a status-guarded update (`updateMany … where status = X`), so a second admin or a retry gets a 409.
- **Idempotency:** withdrawals and campaign operations accept an `Idempotency-Key`; manual deposits cannot repeat a bank reference.
- **Bank details:** AES-256-GCM encrypted, masked in every API response, and every admin view of a full number is audit-logged.
- **Passwords and sessions:** bcrypt (cost 12); the account is re-read on every request, so suspension/ban/role changes apply immediately; a password change invalidates older tokens.
- **Uploads:** content-type and file signature checked, size-limited, random file names, private (owner or admin only), per-user limits.
- **Enumeration:** forgot-password and resend-verification give the same answer whether or not the account exists. Roles are enforced server-side on every route (Stage 22 check).
- **No XSS sinks** in the web app (`dangerouslySetInnerHTML`, `innerHTML`, `eval` are not used) and external links use `rel="noopener"`.

## Changed in this stage
| Area | Change | File |
|---|---|---|
| Token algorithm | Tokens are signed and verified as HS256 only | `src/lib/jwt.ts`, `middleware/auth.ts`, `routes/auth.routes.ts` |
| Brute force | Failed sign-ins are counted **per account** (10 in 15 min → `429 LOGIN_LOCKED`), in addition to the per-IP limit. Cleared on success | `src/lib/login-throttle.ts`, `auth.routes.ts` |
| Timing | Sign-in now does the same password work when the account does not exist, so response time no longer reveals which accounts exist | `auth.routes.ts` |
| Production config | The API **refuses to start** in production with a placeholder JWT secret, a placeholder/zero bank key, a non-https `FRONTEND_ORIGIN`, or a default DB password | `src/lib/prod-checks.ts`, `config/env.ts` |
| Whole-API limit | 600 requests/min per IP across `/api` (safety net; login, register, uploads, withdrawals keep their tighter limits) | `server.ts` |
| CORS | Explicit methods and headers (`Idempotency-Key` included) | `server.ts` |
| Crashes and deploys | Graceful shutdown on SIGTERM/SIGINT (finish requests, close DB); uncaught exceptions exit so PM2 restarts the process | `server.ts` |
| Errors | Malformed JSON → clean 400, oversized body → 413 (no parser internals leaked) | `middleware/errors.ts` |
| Browser protection | Content-Security-Policy, clickjacking block, nosniff, referrer and permissions policies, HSTS (production only) | `boostora-web/next.config.mjs` |
| Tests | `tests/security.test.ts` (lockout window, per-account, memory bound, production checks) | `boostora-api/tests` |

## Known limits — be aware before launch
1. **Sign-in token is kept in browser storage** (session or local). This is exposed if an attacker ever gets script running on the site. The CSP and the absence of XSS sinks reduce that risk; httpOnly cookies would be stronger but need CSRF protection and a same-site domain setup. I have not changed this; tell me if you want it done at the deployment stage.
2. **CSP allows inline scripts** (`'unsafe-inline'`) because Next.js needs it without a nonce setup. This weakens the policy; a nonce-based policy is possible later.
3. **Rate limits and lockouts live in server memory.** Correct for one PM2 instance (the plan). They reset on restart, and would not be shared across several servers.
4. **Account lockout can be abused** to temporarily lock a known account (clears after 15 minutes; password reset still works).
5. **No two-factor authentication**, and **no admin IP allow-list**. Admin accounts are the highest-value target: use a long unique password. 2FA for admins is a sensible next addition.
6. **Uploaded images are stored on the server disk** and need to be in your backups. They are not scanned for malware (they are re-validated as images only).
7. **Not run:** `npm audit` (dependency vulnerabilities), load/concurrency tests against a real database, and any penetration test. These are Stage 25 items; please run `npm audit` in both folders and send me the result.
8. **Email and payments are still not connected**, so reset/verify links are not delivered and there is no provider webhook to secure yet.

## Setup notes
- Production `.env` must have a random `JWT_SECRET` (`node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`), a random `BANK_ENCRYPTION_KEY` (`randomBytes(32).toString('hex')`, **back it up: losing it makes saved bank numbers unreadable**), an `https://` `FRONTEND_ORIGIN`, and a strong database password. The API will exit with a clear message if not.
- Run the API behind Nginx (Stage 26); `trust proxy` is already enabled in production so rate limits see real client IPs.

## Next
Stage 24 (external integrations) is deferred until you approve providers. The next step that needs no third party is **Stage 25 — Testing and QA**. Recommended order: run the Stage 22 checklist first.
