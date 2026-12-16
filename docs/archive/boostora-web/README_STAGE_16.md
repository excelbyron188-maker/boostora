# Stage 16 — Frontend Architecture and Design System

Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS 3 + shadcn/ui-style components (Radix). This is the frontend foundation: layouts, navigation, design system and an API client. **No real screens are connected yet.**

## Run it
1. `cd boostora-web && npm install`
2. `copy .env.example .env.local` (macOS/Linux: `cp`) — `NEXT_PUBLIC_API_URL` points at the API (default `http://localhost:4000`)
3. `npm run dev` → http://localhost:3000
4. Checks: `npm run typecheck`, `npm test`, `npm run build`

The API (`../boostora-api`) allows the frontend origin through `FRONTEND_ORIGIN` (default `http://localhost:3000`).

## What to look at
| URL | What it is |
|---|---|
| `/design-system` | Every component, colour, type size and state on one page |
| `/` | Temporary public home (full site = Stage 21) |
| `/login`, `/register` | Auth layout with "coming in Stage 17" |
| `/earner`, `/advertiser`, `/admin` | The three layouts, each with a sample-data home. Other nav items show a "not built yet" page |

## Structure
- `src/app` — routes. Route groups: `(public)`, `(auth)`; areas `earner`, `advertiser`, `admin`. Each area's `[...slug]` page renders a placeholder for planned screens and 404s for unknown paths. Real screens added later take priority over it automatically.
- `src/components/ui` — button, card, input/select/textarea/field, badge, dialog (modal, bottom sheet, right drawer, left drawer, confirm), toast, skeleton, empty/error states, table.
- `src/components/layout` — `MobileShell` + `BottomNav` (Earner and Advertiser, 5 items each, 430px column), `AdminShell` (sidebar + header, drawer menu on phones), `PublicShell`, `AuthShell`, `PageHeader`.
- `src/components/app` — `BalanceCard`, `StatCard`, `StatusBadge`, `SectionHeading`, `SampleBadge`.
- `src/lib` — `api.ts` (typed client for the API's `{success, message, data}` envelope), `money.ts` (integer kobo formatting/parsing, no floats), `status.ts` (one status → colour map), `nav.ts` (all navigation), `sample-data.ts` (design preview only).
- Colours are HSL variables in `globals.css`; Tailwind and shadcn names both read them. Change the palette there.
- Adding more shadcn components later: `components.json` is set up, so `npx shadcn@latest add <name>` works.

## Honest status
- **Not installed, built or run.** The environment this stage was written in had no npm access. What was actually executed: a syntax check of all 49 frontend source files, and the money helpers (11 checks, all pass). `npm install`, `tsc`, `next build`, Tailwind output and the visual result are **unverified** — expect to fix small type or class-name issues on first run; send me the errors and I will fix them.
- **No route protection.** The layouts do not check who is signed in. The API refuses unauthorised requests, but screens are visible to anyone until sign-in lands (Stage 17) and guards are added (Stages 17/20/22).
- **Sample data** appears only in the three home previews, marked with a yellow "Sample data" badge. Header search/notification/profile in Admin are visual placeholders.
- **Token storage** in `api.ts` (sessionStorage / localStorage with "remember me") is an interim choice; Stage 23 reviews it (httpOnly cookies are the alternative).
- `/design-system` is a developer page; remove or protect it before launch.
- Logo is a placeholder wordmark. Public FAQ/Contact/Terms/Privacy links are omitted until those pages exist (Stage 21).

> Update (Stage 17): the sign-in screens, session handling and route guards described above as missing now exist; see `README_STAGE_17.md` at the package root. `/login` and `/register` are real forms.
