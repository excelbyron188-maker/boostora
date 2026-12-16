# Boostora — Status Report (taken over at Stage 7, updated for Stage 8)

Backend: Express + TypeScript + Prisma (`boostora-api`). Frontend foundation: Next.js (`boostora-web`, Stage 16; layouts and design system only, no screens connected). No Prisma migrations folder yet. Unit tests exist for pure rules only. Nothing has been compiled or run against PostgreSQL.

## Confirmed present in code (not executed)
Auth (register, login by email/username, JWT, /me, logout); role middleware; admin overview + audit logs; task marketplace, proof submission, admin review with ledgered rewards; advertiser campaign create/list/detail/pause/resume/cancel; wallet summary/transactions; bank accounts; withdrawals with admin state machine; manual advertiser deposits; admin financial summary; notifications written to the database; audit log.

## Missing
Real email delivery (verification and reset links exist but are only printed to the dev console); admin seeding; campaign approval/funding/pricing; campaign quantity increase, refunds; advertiser-facing API endpoints from the original spec; tests; frontend.

## Stage 5-7 issues
All eight issues listed at takeover were fixed in Stage 9 (see STAGE_9_SCOPE.md). Fixes are unverified at runtime.

## Added since takeover
Stage 18: Earner frontend (home, task marketplace and detail with start/proof upload, history, wallet, withdrawals, bank accounts, referral, social accounts, notifications, support, profile, security), all connected to the API. Backend additions: `minWithdrawalKobo` in the wallet summary, `POST /api/auth/change-password`, `GET /api/auth/login-history`. Nothing compiled or run; see README_STAGE_18.md.
Stage 17: email verification, password reset (single-use hashed tokens; old sessions end on reset), username availability, stronger password rule, case-insensitive usernames, mail interface with a console-only driver (no email is actually delivered). Frontend sign-up/sign-in/reset/verify screens, session handling and route guards. See README_STAGE_17.md.
Stage 16: frontend foundation (Next.js, Tailwind, shadcn-style components, three layouts, design-system page, API client, money helpers). Also two backend fixes found in the Stage 15 review: REINSTATE now sets email verification if missing (a banned never-verified account could not sign in after reinstatement), and sign-in returns distinct codes for pending/suspended/banned/deactivated accounts (ACCOUNT_PENDING_VERIFICATION, ACCOUNT_SUSPENDED, ACCOUNT_BANNED, ACCOUNT_DEACTIVATED) instead of one ACCOUNT_NOT_ACTIVE.

Stage 8: referrals, commissions, social account verification. Stage 9: notification API, announcements, FAQ, support tickets, contact info/form, rate limiting, bank encryption, admin setup scripts.

Stage 15: admin user management (search, details, activate/verify, deactivate, suspend, ban, reinstate), task list/edit, runtime platform settings (withdrawal minimum, referral rates, refund window, attempts), transaction records, analytics.

Stage 14: admin review queue with full evidence view, reason codes, final rejections, rule-based fraud flags (reused screenshots/links/usernames, speed, velocity, rejections, shared IP), flag confirm/dismiss, earner RESTRICTED state, monitoring screens, audit filters. Rules only — no AI, no automatic punishment.

Stage 13: task start tracking, proof rules per task, screenshot uploads, duplicate detection (file hash, link, username), search/filter/sort marketplace, attempts limit, cancel, expiry job.

Stage 12: admin campaign approval queue, review, approve (creates the earner task) / reject (refunds), admin pause/resume/stop, refund request decisions, budget summary, advertiser management; submission approvals now update campaign progress and spend.

Stage 11: campaign search/filter/sort, summary and order history, stop, quantity increases, refund requests (advertiser side; admin decision comes in Stage 12).

Stage 10: admin-set pricing rules, campaign quote/create/draft/submit with server-side pricing and wallet funding hold, refund of unspent funds on cancel.

## Third-party dependent
Paystack/Korapay deposits, bank payouts, email delivery, social platform APIs — all deferred.
