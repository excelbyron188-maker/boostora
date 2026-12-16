> Historical note: this file records the earlier backend-foundation stage numbering. The current takeover Stage 5 communications implementation supersedes the old “not yet implemented” status below. See the root-level `README_STAGE_5_REPORT.md` for the actual current Stage 5 deliverables and verification state.

# Stage 5 Scope — Backend Foundation

## Delivered
- Express API and TypeScript project scaffold
- PostgreSQL schema using Prisma
- User roles: Earner, Advertiser, Admin
- Account lifecycle/status enums
- Core records: social accounts, tasks, task submissions, campaigns, transactions, bank accounts, withdrawals, notifications, audit logs
- Registration validation and bcrypt password hashing
- Login by email or username
- JWT session token
- Protected `/me` and logout endpoints
- Admin-only overview and audit log endpoints
- API/database health endpoints
- Central error handling and request validation
- CORS and Helmet baseline
- Setup instructions and API examples

## Not yet implemented
- Email verification/reset delivery
- Wallet balance and transaction settlement service
- Task/campaign CRUD and review endpoints
- Withdrawal decision logic
- Payment provider integrations
- Social network API integrations
- File upload service
- Full tests, rate limiting, production hardening and deployment

## Next recommended stage
Stage 6: Core business API — task marketplace and submission lifecycle, campaign CRUD/review lifecycle, wallet ledger service, referrals and notifications, with validation and tests. External payment/email integrations remain excluded.
