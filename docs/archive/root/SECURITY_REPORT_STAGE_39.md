# Boostora — Security Report, Stage 39

Scope: read of the real backend (`server.ts`, auth middleware, JWT, rate limiting, login lockout, uploads, audit service, financial routes, production checks) and frontend (`next.config.mjs`, token storage in `lib/api.ts`). **Nothing was run against a live system.** No dependency audit was possible (no registry access; the API has no lockfile). Findings below come from reading code.

## Already sound (verified by reading)
- JWT algorithm pinned to HS256 on sign and verify; account loaded from the database on every request, so suspension, role change and password change take effect immediately.
- Role checks (`requireRole`), restricted-account checks (`requireUnrestricted`), account-level login lockout counted before the slow password check, bcrypt cost 12, single-use hashed email/reset tokens that invalidate older ones.
- Withdrawals: per-user lock inside a transaction, balance check inside it, optional Idempotency-Key with unique constraint.
- Uploads: raw image body, real type from file bytes, declared type must match, random 128-bit names, SHA-256 de-duplication, hourly and daily limits, owner/admin-only read, strict key pattern, path-safe `sendFile`.
- Production start-up refuses placeholder secrets, non-https frontend origin, weak DB password. Helmet, CORS pinned to one origin, 1 MB JSON limit, global and route rate limits.

## Fixed in this stage (small, no schema, no API contract change)
| # | Issue | Change |
|---|---|---|
| F1 | Audit `details` were written as given; a future caller could log a password, token or full account number | New `lib/audit-redact.ts`; `audit()` masks sensitive keys at any depth (last-4 fields kept) |
| F2 | No audit event for withdrawal requests, default-bank-account change, or bank-account removal | Added `WITHDRAWAL_REQUESTED` (amount, reference only), `BANK_ACCOUNT_DEFAULT_CHANGED`, `BANK_ACCOUNT_REMOVED` (last 4 only). The withdrawal audit is written after the transaction commits and a write failure is logged, not returned, so a committed request is never reported as failed. Ledger, balance checks and transitions untouched |
| F3 | Uploaded images served without file-specific hardening | Image downloads now also send `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox` |

## Outstanding — need your decision (not implemented)
Severity is my judgement from the code.

1. **Bearer token in browser storage (High).** Token lives in `sessionStorage`, or `localStorage` for 30 days with "remember me". Any script injection (XSS) can read it. Mitigated today by React escaping and the CSP, but not eliminated. *Proposed:* HttpOnly, Secure, SameSite=Lax cookie issued by the API; CSRF protection (double-submit token or `Origin` check on every state-changing request); CORS `credentials: true` with the single allowed origin; web and API on the same registrable domain (e.g. `app.` and `api.`); keep Bearer accepted during a transition; add server-side session revocation (today tokens are stateless and only a password change invalidates them). Touches every frontend API call, so it needs its own approved stage and tests for concurrent sessions, logout and role boundaries.
2. **CSP allows `'unsafe-inline'` for scripts and styles (Medium).** Needed by Next.js and by the Stage 36 theme script. *Proposed:* per-request nonces via Next middleware (makes pages dynamic), or hashes for the known inline scripts; styles can stay inline longer. Must be tested on a real build; Stage 38 files (`sw.js`, `offline.js`) are same-origin and need no change.
3. **Rate limits and login lockouts are in process memory (Medium if more than one API instance, Low for one).** *Proposed:* shared store. Options: Redis (best), or a PostgreSQL counter table (needs a migration). Keep today's limits; migrate behind the existing `createLimiter` / `createFailureTracker` interfaces.
4. **No admin two-factor authentication (High for a money platform).** Needs new stored data (TOTP secret, hashed backup codes) so a **schema change and migration need your approval**, plus enrolment and recovery flows and a break-glass procedure so no admin is locked out. *Proposed:* optional TOTP first, then required for admins after a grace period.
5. **Admin IP restrictions (Low priority).** Not justified yet; they risk locking admins out. Revisit if admins use fixed networks.
6. **Uploads on local disk, no malware scan (Medium).** Type is verified from bytes, files are never executed and are served sandboxed, so risk is limited to images being stored. *Proposed:* object storage with private access and signed short-lived URLs, a scanner (e.g. ClamAV) in the upload path, a retention policy, and backups of `UPLOAD_DIR` until then.
7. **Password reset and verification tokens travel in the URL (Low).** Referrer policy limits leakage; the pages should remove the token from the address bar after reading it. Frontend change, not made.
8. **`express.urlencoded({ extended: true })` is enabled (Low).** The API appears to use JSON only; `extended: false` would reduce parser surface. Not changed because I could not test every client.
9. **Audit coverage not complete (Low/Medium).** Handlers with no direct audit call: support ticket create/reply/close, contact requests, notification read, task start, resend-verification. Mostly low-value events; admin review decisions are audited inside `reviewSubmission`. Decide which should be recorded.
10. **Dependencies unchecked (unknown).** `npm audit` for both packages, a backend lockfile, and review of deprecated packages are still to do (Stage 25A).

## Tests
| Check | Result |
|---|---|
| `tests/audit-redact.test.ts` (4) on a minimal stand-in runner | 4 of 4 passed |
| Syntax parse of all touched backend files | Passed |
| Real Vitest, backend typecheck, build, integration tests of the new audit calls, upload header check on a running server, dependency audit | **Not run** |

## Risks accepted by this stage
None accepted on your behalf. Items 1-10 stay open.

## Deployment requirements (unchanged)
Production env checks above; HTTPS only; reverse proxy sets the client IP header (`trust proxy` is 1); back up `UPLOAD_DIR`, the database and `BANK_ENCRYPTION_KEY`.
