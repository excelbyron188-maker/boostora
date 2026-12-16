# Boostora Stage 5 — Communications implementation report

## Scope and source baseline
Implemented against the supplied `Boostora_Stage_4_Complete.zip` archive (internal source directory `Boostora_Stage_24`). Existing Next.js + Express + Prisma architecture and prior stages were retained. Existing FAQ and announcement management and user/admin support ticket workflows were extended, not replaced.

## Implemented

### Email provider and delivery
- Added a server-side Resend REST adapter using Node's native `fetch`; no API secret is sent to the browser.
- Added explicit `EMAIL_PROVIDER=resend` activation. Merely adding credentials does not silently switch the integration on.
- Validates required Resend configuration at backend startup. `EMAIL_FROM` supports `Boostora <mail@verified-domain.com>` or a plain address.
- Added a PostgreSQL-backed email outbox with pending/sending/sent/delivered/bounced/complained/failed/expired states, attempt counters, exponential retry backoff, expiry, provider message IDs and sanitized failure records.
- Added signed Resend webhook verification using Svix headers, timestamp tolerance, unique event IDs and idempotent delivery/bounce/complaint event processing. Provider acceptance is recorded as SENT; DELIVERED is used only after a verified delivery webhook.
- Added an atomic claim step so separate API instances do not process the same queued row concurrently, plus stale-worker recovery after process interruption.
- Added a polling worker that resumes pending messages after restarts. The timer only wakes the durable database worker; email jobs are not stored in memory.
- Registration verification and password-reset messages now enter the outbox. Verification links expire after 24 hours; password-reset links expire after one hour.
- Added preference-aware email for existing notification events covering security/account, wallet/deposits, withdrawals, campaigns, task submission decisions and support.
- Added contact-form receipt and support inbox emails, and support-ticket receipt messages.
- Console email remains development-only and never reports real delivery.

### Notifications
- Added per-user preferences for in-app notifications, email master switch and security, wallet, campaign, support and task categories.
- Added authenticated GET/PUT preference endpoints with input validation and audit logging.
- Added a user-facing preference panel to the existing notifications page used by both account areas.
- Added an administrator notifications screen and in-app admin alerts for new support tickets and public contact requests.
- Existing notification list, unread count, read-one and read-all endpoints remain intact.

### Customer support and content
- Preserved existing ticket creation, replies, reopen/close flow, search/filter, contact requests and FAQ/announcement management.
- Added ticket assignment to active administrators, assignee listing, assignment audit events and a control on the admin ticket detail page.
- Added private support evidence uploads (PNG/JPEG/WebP, configured size cap, max three images on ticket creation), owner/admin-only retrieval, ticket association, and cleanup protection so task-proof cleanup cannot delete support evidence.
- Added email receipt to the ticket owner and optional support inbox notification when a ticket is opened.
- Existing admin ticket replies/status changes continue to create in-app notifications; they now also enqueue category-preference-aware email.
- Added admin email-outbox monitoring, status counts, failure details and retry controls, with a dedicated Admin > Email delivery page.
- Existing FAQ create/edit/publish/delete and announcement create/edit/audience/expiry functions were retained.

## Files created
- `boostora-api/src/integrations/providers/resend-email.ts`
- `boostora-api/src/services/email-outbox.ts`
- `boostora-api/src/services/resend-webhooks.ts`
- `boostora-api/prisma/migrations/202612140005_stage5_communications/migration.sql`
- `boostora-api/tests/resend-email.test.ts`
- `boostora-web/src/components/app/notification-preferences.tsx`
- `boostora-web/src/app/admin/email/page.tsx`
- `boostora-web/src/app/admin/notifications/page.tsx`
- `README_STAGE_5_REPORT.md`

## Files modified
- Backend: Prisma schema, environment validation/example, provider registry, mailer, auth-token email service, notification service/routes, support routes, financial withdrawal request flow, admin system routes and API server worker startup.
- Frontend: admin ticket detail, admin support description, admin API client, admin navigation and earner/advertiser notifications page.

## Database changes
Migration `202612140005_stage5_communications` adds:
- `EmailOutbox` durable email queue table and indexes.
- `EmailProviderEvent` unique provider webhook event table and indexes.
- `EmailOutbox.acceptedAt` distinguishes provider acceptance from delivery confirmation.
- `UploadedFile.supportTicketId` associates private evidence with tickets and protects it from orphan cleanup.
- `NotificationPreference` per-user preference table and user relation.
- `SupportTicket.assignedToId` nullable relation to an administrator and index.

Migration is additive. No existing records are deleted or rewritten. Apply using `npm run db:deploy` after validating against a disposable PostgreSQL database first.

## Required owner configuration
Set these in the **backend** environment on Render or local backend `.env`:

```dotenv
EMAIL_PROVIDER=resend
RESEND_API_KEY=re_...                         # Secret; Resend Dashboard > API Keys
EMAIL_FROM="Boostora <notifications@yourdomain.com>" # Sender domain must be verified in Resend
EMAIL_REPLY_TO=support@yourdomain.com         # Optional
SUPPORT_EMAIL=support@yourdomain.com          # Optional; receives contact/ticket alerts
```

Also configure the domain's DNS records exactly as Resend presents them (SPF/DKIM and any requested records). Verify the sending domain in Resend before expecting delivery. Never put `RESEND_API_KEY` in a `NEXT_PUBLIC_*` variable, frontend `.env`, source control, or a browser.

## Checks and verification truth
- Source/archive inspection: completed.
- Provider adapter automated tests: added, but not executed in this environment.
- Prisma schema validation/generation: **not executed**; backend dependency installation could not complete because the package registry request timed out and the existing partial `node_modules` lacked Prisma.
- Backend typecheck/build: **not executed** for the same dependency limitation.
- Frontend typecheck/build: **not executed**; frontend dependencies were not installed in this environment.
- PostgreSQL migration and data-preservation tests: **not executed**; no disposable PostgreSQL connection was available.
- Real Resend delivery: **not executed**; owner API key and verified domain are required.
- Browser walkthrough: **not executed**; browser runtime was unavailable.

Therefore this report does not claim Stage 5 has passed all acceptance criteria or that real emails have been delivered. The code and migration have been prepared; verification remains pending.

## External actions remaining
1. Create a Resend account and API key.
2. Verify the sending domain and configure the DNS records Resend supplies.
3. Set the backend environment variables above.
4. Apply the new Prisma migration.
5. Run backend/frontend checks and test actual delivery to a controlled inbox.
6. Configure a real monitored `SUPPORT_EMAIL` address if the owner wants staff ticket/contact alerts.

## Known limitations to resolve before claiming full acceptance
- Support ticket evidence attachments are implemented for up to three PNG/JPEG/WebP images per new ticket. General document/PDF attachments are not enabled; this is intentionally restricted to image evidence.
- Email delivery is at-least-once, not exactly-once: a provider may accept a message immediately before a network interruption. The outbox records provider IDs and retries safely, but Resend's email API does not provide a universal idempotency guarantee for this flow.
- Notification preference endpoints and admin email monitoring are implemented but require generated Prisma client and full build/test verification.

## Follow-up verification pass (2026-12-14)
Additional checks performed after the initial report:
- Structural QA: **36/36 passed** (`npm run qa:static`).
- TypeScript/TSX syntax transpilation: **299 source and test files parsed; 0 syntax diagnostics** using the globally available TypeScript compiler API. This is a syntax-only check, not a project typecheck.
- Resend adapter runtime smoke test: **passed** for API URL, server-side bearer authentication, `Idempotency-Key`, recipient/reply-to payload, provider message ID handling, and HTTP 403 rejection handling.
- Frontend source scan: no `RESEND_API_KEY` or `RESEND_WEBHOOK_SECRET` references found in `boostora-web`.
- Dependency installation was attempted with `npm ci --no-audit --no-fund`, but package-registry access timed out. The partial `node_modules` directory is incomplete and is not included in the deliverable archive.

### Exact remaining verification blockers
- Backend and frontend dependency installation must complete in an environment with npm registry access.
- Then run `npm ci`, `npm run db:validate`, `npm run prisma:generate`, `npm run typecheck`, `npm test`, and `npm run build` in `boostora-api`; run `npm ci`, `npm run typecheck`, `npm test`, and `npm run build` in `boostora-web`.
- Apply `202612140005_stage5_communications` to a disposable PostgreSQL database and test both clean migration deployment and upgrade from the Stage 4 schema.
- Run the full ticket, notification-preference and outbox integration tests against PostgreSQL.
- Configure Resend webhook endpoint `https://<public-api-host>/api/webhooks/resend` and subscribe to `email.delivered`, `email.delivery_delayed`, `email.bounced`, and `email.complained`. Copy the webhook's `whsec_...` signing secret to backend `RESEND_WEBHOOK_SECRET`.
- Send a controlled test email using a verified sender domain and verify delivery/bounce events in Resend and the Boostora admin Email delivery page.

The above are not claimed as passed. The application implementation is present, but Stage 5 acceptance remains conditional on these checks.
