# Stage 17 — Authentication (backend additions + frontend screens)

## Setup after unzipping
1. `cd boostora-api && npm install && npx prisma generate`
2. `npx prisma migrate dev --name stage17_auth_tokens` (adds `AuthToken`, `AuthTokenType`, `User.passwordChangedAt`)
3. `npx tsc --noEmit` and `npm test`, then `npm run dev` (API on :4000)
4. `cd ../boostora-web && npm install`, copy `.env.example` to `.env.local`, `npm run typecheck`, `npm run dev` (web on :3000)

## What was added
**Backend (`boostora-api`)**
- `GET /api/auth/username-available?username=` — case-insensitive, rate limited. Registration and sign-in now also treat usernames case-insensitively (previously "Ada" and "ada" could both exist).
- `POST /api/auth/verify-email`, `POST /api/auth/resend-verification` — single-use, 24-hour links. Verifying activates a PENDING_VERIFICATION account; it never lifts a suspension or ban.
- `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` — single-use, 1-hour links; the reset replaces the password and **ends every older session** (`passwordChangedAt`, checked on each request). Forgot/resend answer identically whether or not the email has an account.
- Password rule: 8+ characters, a letter and a number, at most 72 bytes (bcrypt's limit; longer was silently cut off before).
- Only a SHA-256 hash of each link token is stored. Rate limits and audit entries on all of the above.
- **Email delivery is NOT connected.** `services/mailer.ts` is the interface; its only driver prints the message and link to the server console in development and sends nothing in production. Until a provider is chosen, admins activate accounts from `POST /api/admin/users/:id/status` (ACTIVATE).

**Frontend (`boostora-web`)**
- Screens: `/welcome`, `/register` (account-type step, then details with live username check, password checklist, confirm, referral code from `?ref=`, terms checkbox), `/login` (remember me; separate messages for wrong password, pending, suspended, deactivated, closed, rate-limited), `/forgot-password`, `/reset-password?token=`, `/verify-email?token=`. Show/hide password, validation, loading and error states throughout.
- Real session: token restored on load via `/api/auth/me`; expired/rejected sessions and accounts suspended mid-session sign the person out with an explanatory message; sign-out button (Profile screens, Admin header).
- Route guards: Earner, Advertiser and Admin areas require the matching account type; signed-in people on `/login` or `/register` are sent to their own area; `?next=` only follows paths inside the person's own area.
- `NEXT_PUBLIC_EMAIL_DELIVERY=off` (default) makes the screens say plainly that no email is sent yet. Set it to `on` when delivery exists.

## How to try it without email
Register in the web app, then either activate the account via the admin endpoint / `npm run user:activate` (API), or open the verification link printed in the API console.

## Executed vs. not executed
Executed: syntax check of all 47 API and 70 web source files; 24 checks on the new API rules (password, token hashing/expiry, session-vs-password-change); 13 checks on the web path-safety and validation helpers. **Not executed:** `npm install`, TypeScript compile, `next build`, any test runner, the Prisma migration, any request against a running API or PostgreSQL, and every screen in a browser. The new routes, the migration and all forms are untested; expect small fixes on first run.

## Known gaps
- Terms and Privacy pages do not exist yet (Stage 21); the checkbox is a plain statement without links.
- Session token is kept in browser storage (Stage 23 reviews httpOnly cookies). Rate limits are in memory (single server process).
- No "change password while signed in", no login-history screen, no multi-device sign-out (Stages 18/19/23).
- Resend/verify messages are only visible in the dev console until a mail provider is connected (Stage 24).
