# Boostora — Stage 21: Public Website

The public site (`boostora-web/src/app/(public)`) is now complete and shares the Boostora identity (deep green, lime, Inter).

## Pages
| Route | Content |
|---|---|
| `/` | New home: hero with Earner / Advertiser sign-up buttons, how it works, two-sided benefits, trust points, call to action |
| `/how-it-works` | Step-by-step for earners and advertisers |
| `/earners`, `/advertisers` | Benefits, task types / before-you-start checklists, sign-up links (`/register?type=earner` or `advertiser`) |
| `/faq` | Live from `GET /api/support/faqs` (what admins publish in Admin → Content). Search + topic filter. Shows a short starter FAQ only while none are published |
| `/contact` | Form → `POST /api/support/contact-requests` (appears in Admin → Support); channels from `GET /api/support/contact` (`SUPPORT_EMAIL`, `SUPPORT_WHATSAPP`, `SUPPORT_TELEGRAM`, `SUPPORT_HOURS` on the API) |
| `/security` | What is actually implemented (bcrypt passwords, email verification, AES-256-GCM bank encryption, ledger, audit logs, review) plus safety tips |
| `/terms`, `/privacy`, `/cookies` | Drafts, with contents list |
| `/sitemap.xml`, `/robots.txt` | Generated. Dashboards and `/design-system` are disallowed |

Sign up and Sign in are the existing `/register` and `/login` pages, linked from the header, home page and CTAs.

## Other changes
- `PublicShell`: working header (active link, mobile menu, skip link) and a 4-column footer. `<main>` landmark added.
- Placeholder home page and the "Example wallet" hero card replaced (card shows ₦0.00, labelled as an example).
- `src/lib/site.ts` (links, constants), `src/lib/public-api.ts` (public API calls, validation), `src/components/public/*`.
- `tests/public-site.test.ts` (links all resolve to pages, contact links, contact validation, FAQ grouping).

## Setup
Add to the web environment (see `.env.example`): `NEXT_PUBLIC_SITE_URL=https://your-domain` (used by the sitemap). Set `FRONTEND_ORIGIN` on the API to the same site so the contact form and FAQ calls are allowed by CORS.

## Honest status
- **Legal pages are drafts, not legal advice.** They show a "not yet reviewed by a lawyer" notice until you set `NEXT_PUBLIC_LEGAL_REVIEWED=yes`. Have a Nigerian lawyer review them (and your company name/address, NDPA registration) before launch.
- **Not run:** `npm install`, `next build`, `tsc` for the whole app and `vitest` could not be run in the build environment (no network). What was run: the pure logic of the new `site.ts` / `public-api.ts` (links, contact URLs, validation, FAQ grouping) compiled with `tsc` and checked with Node assertions; all passed. Please run `npm install && npm run typecheck && npm test && npm run build` in `boostora-web`.
- Contact messages are stored for admins; no email is sent (no email provider connected yet).
- No real-world imagery or logo yet; the placeholder "B" wordmark remains until you supply a logo.
- No stats, testimonials or prices are shown, because none exist yet. Add them only when real.
- Cookie page says no advertising/analytics tools are used. Update it if you add analytics in Stage 24.

## Next
Stage 22 — Frontend and Backend Integration (end-to-end verification of every flow against a live PostgreSQL database).
