# Boostora Stage 15 — Complete Admin System (backend)

New endpoints are under `/api/admin` (admin accounts only, checked on the server on every request). No frontend yet (Stage 20).

## Where each admin capability lives
| Capability | Endpoints | Stage |
|---|---|---|
| Dashboard counts | `GET /api/admin/overview` | 5, extended 12/14 |
| **Analytics** | `GET /api/admin/analytics/overview?days=30` | **15** |
| **User list/search/filter** | `GET /api/admin/users` | **15** |
| **User details** | `GET /api/admin/users/:id` | **15** |
| **Activate / verify / deactivate / suspend / ban / reinstate** | `POST /api/admin/users/:id/status` | **15** |
| Restrict / lift (fraud) | `/api/admin/review/users/:id/restrict`, `/unrestrict` | 14 |
| Advertiser management | `/api/admin/advertisers…` | 12 |
| **Task management** (list, detail, edit) | `GET /api/admin/tasks`, `GET/PATCH /api/admin/tasks/:id`; create and pause/archive at `/api/admin/business/tasks…` | **15** |
| Task review | `/api/admin/review/…` | 14 |
| Campaign management | `/api/admin/campaigns…` | 12 |
| Withdrawal review, manual deposits, financial summary | `/api/financial/admin/…` | 7 |
| **Deposit / transaction records** | `GET /api/admin/transactions` | **15** |
| **Platform settings** (commission, referral, withdrawal, refund window, attempts) | `GET/PATCH /api/admin/settings`, `GET /settings/history` | **15** |
| Campaign prices and earner rewards per engagement | `/api/pricing/admin` | 10 |
| Referral commissions (approve/pay) | `/api/referrals/admin/commissions` | 8 |
| FAQ, announcements, support | `/api/support/admin/…`, `/api/announcements/admin` | 9 |
| Social account verification | `/api/social-accounts/admin…` | 8 |
| Audit logs (filters) | `GET /api/admin/audit-logs` | 5, filters 14 |

## User management
- `GET /users` — filters `accountType`, `status`, `verified`, `q` (name, username, email or exact referral code), `createdFrom/To`, `sort`. Never returns password hashes.
- `GET /users/:id` — profile, wallet position (ledger, reserved, available), withdrawals by status, open tickets, social accounts, submissions (earner) or campaigns (advertiser), fraud risk profile (earner), status history, last 10 sign-ins (time, IP, browser), recent admin actions on the account.
- `POST /users/:id/status` `{ action, reason }`:
  - `ACTIVATE` — from PENDING_VERIFICATION, DEACTIVATED or SUSPENDED. For a pending account this is **manual email verification** (sets `emailVerifiedAt`), the stand-in until email delivery exists. Not from BANNED or RESTRICTED.
  - `DEACTIVATE`, `SUSPEND` — from ACTIVE or RESTRICTED; reason required.
  - `BAN` — from any non-admin state except BANNED; reason required.
  - `REINSTATE` — the only way out of a ban; reason required.
  - Admins cannot be changed here and nobody can change their own status. The change is applied only if the status is still what the admin saw (two admins cannot overwrite each other). Each change is stored (`AccountStatusChange`), audited and notified to the user. Deactivated, suspended and banned accounts cannot sign in, and existing sessions stop working immediately.
  - Pending withdrawals, submissions and campaigns are **not** changed automatically; the response lists how many exist so the admin can handle them.

## Task management
- `GET /tasks` — filters `status`, `platform`, `source=manual|campaign`, `q`, `sort`; shows spots left and pending submissions.
- `PATCH /tasks/:id` — title, instructions, engagement type, target link, reward, quantity, proof type, expiry (null removes it). Quantity cannot go below spots already taken. Campaign tasks cannot be edited here. A new reward applies to submissions from then on; those already waiting keep theirs. Before/after values go to the audit log.

## Platform settings
Five settings, editable at runtime, each with limits: `MIN_WITHDRAWAL_KOBO`, `REFERRAL_EARNER_COMMISSION_BPS`, `REFERRAL_ADVERTISER_COMMISSION_BPS` (max 50%), `REFUND_WINDOW_DAYS`, `MAX_SUBMISSION_ATTEMPTS`. The `.env` value is the default; `PATCH /settings { values: { KEY: 600000, OTHER: null }, reason }` overrides it (`null` restores the default). All values are validated before any is saved. Changes apply to new activity only; existing commissions and withdrawals keep their terms. Every change is audited with old and new values. Settings are cached in memory, refreshed on save and every 60 seconds.

## Analytics
Users by type/status and signups per day; submissions per day by status; approved tasks and rewards by platform; tasks and campaigns by status; wallet totals by type and withdrawals in the period; action queues; and an all-time **operating revenue** figure (delivered advertiser spend − refunds of delivered work − rewards paid for campaign tasks). It excludes hand-made tasks and referral commissions and is not an accounting statement. Day buckets are UTC.

## Not done / not verified
- **Not compiled and not run against PostgreSQL** (no npm access in this environment). Executed: 51 unit checks (adds 10 for account rules and settings), a syntax check of all 45 TypeScript files and a schema relation check. The new routes, the raw SQL in `/analytics/overview` and the migration are untested.
- A withdrawal fee setting was left out: withdrawal fees are fixed at 0 and adding one changes the balance logic, which needs its own careful stage.
- Settings live in process memory; with several server processes a change can take up to a minute to reach the others.
- No role levels among admins: every admin can do everything here. Admin accounts are created with `npm run admin:create`.
- Email verification and password reset do not exist yet; manual activation is the stand-in.
