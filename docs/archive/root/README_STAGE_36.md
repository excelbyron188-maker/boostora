# Boostora — Stage 36: Dark Mode and Theme Experience

## Status
Implemented, frontend only. **Partly verified.** The theme logic and the pre-paint script were tested (real script run against a fake page), contrast ratios were computed, and a two-theme sample using the same colour values was viewed in headless Chromium. Real Vitest, typecheck, lint, `next build`, and a look at the real styled screens in both themes were **not** done (no package install possible). Stage 25A is still outstanding; Stages 26-36 have never been built together.

## Starting point
Colours were already CSS variables (`globals.css`) mapped into Tailwind, so most screens could switch by redefining variables. Not switchable as written: 65 uses of `bg-white`, and text that used the brand greens (`text-brand-deep` 39 uses, `text-brand-green` 57) which are too dark to read on a dark surface.

## What changed
1. **Dark palette** in `globals.css` (`:root[data-theme="dark"]`): background, card, text, muted text, border, subtle, pale, lime-soft, success, warning, error and info. Brand fills (`brand-deep`, `brand-forest`, `brand-green`, lime) are **not** changed, so white-on-green surfaces (balance card, headers, dark buttons, selected chips) look the same in both themes.
2. **Two new tokens**, `brand-link` and `brand-ink`, for green *text* and accents: same as before in light mode, lighter in dark. Replaced `text-brand-green` → `text-brand-link`, `text-brand-deep` → `text-brand-ink` (88 places), `ring-brand-green` → `ring-brand-link` (focus rings), progress bars and unread dots → `bg-brand-link`, and chart greens. Also set `ring` in `tailwind.config.ts`.
3. **Surfaces**: every plain `bg-white` is now `bg-card`; `bg-white/90`, `/95` → `bg-card/90`, `/95`; `ring-white` → `ring-card`. Translucent white on dark-green hero areas (`bg-white/10`, `text-white`) is deliberately unchanged.
4. **Theme logic** (`src/lib/theme.ts`, `src/components/theme-provider.tsx`): choices System / Light / Dark. Stored in `localStorage` key `boostora-theme` on this device only (non-sensitive; nothing is sent to the server, nothing to do with sessions). System follows the device and updates live; changes in another tab are picked up; blocked storage falls back to the device setting without errors.
5. **No white flash**: a small inline script in `<head>` sets `data-theme` before first paint. It is guarded so storage or `matchMedia` failures can never throw. `<html>` has `suppressHydrationWarning` and the provider starts from the same state on server and client, so there is no hydration mismatch; the toggle shows the real choice after mount.
6. **Where to change it**: Appearance control on the earner and advertiser Profile screens; icon button in the admin header, the public site header and the sign-in/register screens; also on the design-system page.
7. Native controls and scrollbars follow via `color-scheme`.

## Contrast (computed WCAG ratios, dark palette)
Text on card 15.0:1; muted text 7.8:1; links 8.7:1 (6.9:1 on the pale surface); green heading text on pale surface 11.3:1; success text 7.8:1; error text 5.2:1; warning text 10.5:1. White on the fixed brand greens: 10.1:1 (deep), 5.6:1 (green), 12.4:1 (forest). Light-mode values were not changed.

## Files created
`src/lib/theme.ts`, `src/components/theme-provider.tsx`, `tests/theme.test.ts`, `README_STAGE_36.md`

## Files modified
`src/app/globals.css`, `tailwind.config.ts`, `src/app/layout.tsx`, `src/providers.tsx`, `src/components/layout/{admin,public,auth}-shell.tsx`, `src/app/{earner,advertiser}/profile/page.tsx`, `src/app/design-system/showcase.tsx`, and the colour-class swaps across about 60 component and page files (class names only; no logic, text or behaviour).

## Not changed
Backend, schema, authentication, API clients, financial logic, routes, navigation items, the 430px mobile shell, security headers.

## Checks actually executed
| Check | Result |
|---|---|
| Syntax parse of all new/edited files | Passed |
| `theme.test.ts` (5): preference rules, and the real init script run in a sandbox with stored choice, device setting, blocked storage and missing `matchMedia` | 5 of 5 passed |
| Every other test file on the Vitest stand-in (API 11, web 15) | All passed that could load; same five files as before need packages not installed (`integrations`, `ticket-search`, `notification-entity`, `nav-helpers`, `onboarding`) |
| Leftover hard-coded `bg-white`, `text-brand-deep`, `text-brand-green` in `src` | None |
| Two-theme sample in headless Chromium at 360px | Looked correct in both themes (hand-written CSS with the same colour values, not the Tailwind build) |
| Real Vitest, typecheck, lint, build, real screens in both themes, hydration warnings in the browser console, responsive checks | **Not run** |

## Known limitations
- **Not seen on real screens.** Class swaps were done mechanically; some page may still have a surface or text colour that reads badly in dark. Walk every area in dark mode (public, auth, earner, advertiser, admin, dialogs, dropdowns, tables, toasts, charts) before relying on it.
- Fixed brand-green fills used as chip/selection backgrounds (`bg-brand-deep`) have low separation from the dark page (about 1.7:1); the white text on them is clear and they also use borders. Say if you want a lighter dark-mode variant.
- Alert/badge tints such as `bg-success/10` are translucent and should work on dark, but are unchecked.
- The pre-paint script is an inline script. Today's CSP allows that (`'unsafe-inline'`). If Stage 39 tightens the CSP with nonces, this script needs the nonce or a hash.
- The browser-toolbar colour (`theme-color`) stays deep green in both themes.
- Choice is per device and browser; it does not follow the account across devices (that would need a stored setting and approval).
- The public marketing pages' images or illustrations, if any are added later, need a dark review.

## To verify on a real build
Fresh browser with the OS in dark: first paint is dark with no white flash and no console hydration warning; set Light on a dark OS and reload; set System and flip the OS setting while open; open two tabs and change one; block storage and reload; toggle on each Profile, admin header, public header, auth screens; dialogs, toasts, tables, forms, charts and the notification list in dark; keyboard focus ring visible in both themes; 320px width.

## Recommendation
Run Stage 25A and verify Stages 26-36 together, including a dark-mode walkthrough of every screen, before Stage 37 (responsive desktop refinement).
