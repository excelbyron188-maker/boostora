# Boostora — Stage 22: Frontend and Backend Integration

**Important: nothing in this stage was run against a live database.** The build environment has no network, no `node_modules`, and no PostgreSQL. This stage verified what can be verified from source, and adds the tools to verify the rest on your machine in about 30 minutes.

## What was checked (from source, and it passed)
- **Endpoint contract:** all 127 API calls made by the web app were matched (method + path) to the 138 routes in the API. **0 mismatches.**
- **Field names:** every field named in the web app's response types exists somewhere in the API code or Prisma schema (a weak check; it catches typos only).
- **Status values:** every uppercase status/enum string used in the web app exists in the Prisma enums or API code.
- **Access control (static):** the only routes with no sign-in guard are the intended public ones (register, login, username check, email verify/resend, forgot/reset password, referral validate, FAQ, contact info, contact form, health). All admin routers apply admin-only guards at router level.
- **Special requests:** raw-image proof upload (`express.raw`) and the `Idempotency-Key` header for withdrawals are handled on the API side.

## What was added
| File | Purpose |
|---|---|
| `boostora-web/tests/api-contract.test.ts` | Vitest: fails if any frontend call has no matching API route. Runs with `npm test` |
| `boostora-api/scripts/smoke.mjs` (`npm run smoke`) | Live test of a running API: health + database, public endpoints, **every non-public route returns 401 with no token**, forged token refused, and (optional) role checks with real Earner/Advertiser/Admin logins |
| `docker-compose.yml` | Local PostgreSQL 16 for integration testing |

The smoke script's logic was dry-run against a mock server (it parsed the routes and ran all checks); it has not run against the real API.

## Found, not fixed (needs your machine)
1. **There are no Prisma migrations** (`boostora-api/prisma/migrations` does not exist). Create the first one with `npx prisma migrate dev --name init` and commit the folder. I could not generate it without Prisma installed.
2. Nothing has been confirmed to compile or build: `npm install`, `tsc`, `next build`, `vitest` are all still unrun.

## Run it (in this order)
```bash
docker compose up -d                                   # Postgres
cd boostora-api && cp .env.example .env                # set DATABASE_URL (see docker-compose.yml), JWT_SECRET, BANK_ENCRYPTION_KEY
npm install && npx prisma generate
npx prisma migrate dev --name init                     # commit prisma/migrations
npm run typecheck                                      # API compiles?
npm test
npm run dev                                            # API on :4000
npm run admin:create -- you@example.com adminusername  # asks for a 12+ character password
npm run smoke                                          # in another terminal
cd ../boostora-web && cp .env.example .env.local
npm install && npm run typecheck && npm test && npm run build && npm run dev
```
With `SMOKE_EARNER`, `SMOKE_ADVERTISER`, `SMOKE_ADMIN` set to `email:password` (accounts must be ACTIVE; `npm run user:activate` activates a verified-by-hand user), the smoke test also checks that each role is allowed its own area and refused the admin area.

## Manual end-to-end checklist (do these in the browser, tick as you go)
Email links print in the API console in development (no email provider connected). Copy the link from there.

1. Register an Earner and an Advertiser → verification link in API log → verify → sign in. Wrong password, unverified account, suspended account (suspend from Admin) each show the right message.
2. Admin: create a task (Admin → Tasks). Earner: find it, start, submit proof (upload a screenshot), see it Pending.
3. Admin: Review queue → approve. Earner wallet: reward appears; approve the same one twice → no double credit. Reject another → reason visible to the earner.
4. Earner: add bank account, request a withdrawal below the minimum (refused), then above (accepted). Admin: approve → process → mark paid. Earner: status and balance update, notifications appear.
5. Admin: record a manual deposit for the Advertiser. Advertiser: balance updates. Create a campaign larger than the balance (refused), then one that fits → pending approval.
6. Admin: approve the campaign. Advertiser: pause, resume, increase quantity, cancel, request a refund. Admin: decide the refund.
7. Referral: register a second Earner with the first Earner's referral link; check the referral and commission appear for both sides and in Admin → Referrals.
8. Social accounts: add one as Earner; verify and reject (with reason) from Admin.
9. Support: open a ticket as a member, reply as Admin, change status. Send the public contact form; see it in Admin → Support. Publish a FAQ and an announcement; see them on `/faq` and in the member app.
10. Role walls: while signed in as Earner, open `/admin` and `/advertiser` (must redirect); the reverse for Advertiser. Let a session expire (or delete the token) and confirm you are sent to sign in.
11. Phone widths (375/393/402) for each area; offline/stopped API shows the error state with Retry, not a blank page.

Report anything that fails with the screen and the message and I will fix it.

## Not done
- Rate-limit and idempotency behaviour under concurrent load, and database-level concurrency tests (Stage 23 / 25).
- Automated browser tests (Stage 25).
- Everything third-party (Stage 24).

## Next
Stage 23 — Security and Hardening. It is best done after the checklist above passes, so security fixes are not mixed with integration bugs.
