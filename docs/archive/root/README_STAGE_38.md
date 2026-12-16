# Boostora — Stage 38: Installable Web App

## Status
Implemented, frontend only. **Partly verified.** The service-worker logic was run against a fake worker scope (8 of 8 checks passed on a minimal stand-in test runner), all touched files parse, and icons were viewed. Real Vitest, typecheck, lint, `next build`, a real browser install, and Lighthouse/DevTools checks were **not** run (no npm access). Stage 25A is still outstanding.

## Assessment
- Auth uses a bearer token held by the page and sent in an `Authorization` header to a **different origin** (the API). A service worker that only touches page navigations never sees API calls or the token, so installability does not interfere with sign-in, protected routes or logout.
- CSP already allows same-origin workers, manifest and icons (`default-src 'self'` covers `worker-src` and `manifest-src`). No CSP change was made.
- Decision: **no caching of the app**. The worker's only job is to show a static offline page when a page load fails. This avoids every stale-data risk in 38.3.

## What changed
1. `src/app/manifest.ts` → `/manifest.webmanifest`: name Boostora, standalone, portrait, scope `/`, start_url `/`, theme and background `#064D2B` (the existing theme-color), three icons (192, 512, maskable 512).
2. Icons in `public/icons/`: the existing lime "B" tile logo, generated at 192/512/maskable-512/apple-touch-180. **These are rendered from the current placeholder logo; replace them when the final logo is supplied.**
3. `public/sw.js`: handles only `navigate` requests; network first; on failure returns the cached `/offline.html`. Precaches only `/offline.html`, `/offline.js` and one icon. Never calls `cache.put`, never stores pages, API data or tokens. Old cache versions are deleted on activate.
4. `public/offline.html` + `offline.js`: plain message, "Try again" button, light/dark via system setting, no account data, no inline script (CSP-tightening friendly).
5. `src/components/pwa-register.tsx`, added in `providers.tsx`: registers the worker in **production builds only**; silent on failure.
6. `src/components/install-app.tsx`: "Add Boostora to your device" button on the earner and advertiser Profile screens. It appears only when the browser fires `beforeinstallprompt` (so not on iPhone Safari, not when already installed). iPhone users use Share → Add to Home Screen.
7. `layout.tsx` metadata: icons, apple-touch icon, `appleWebApp` (capable, title, default status bar).
8. `next.config.mjs`: `/sw.js` served with `Cache-Control: no-cache, no-store, must-revalidate` so updates and removal reach devices.

## Files created
`src/app/manifest.ts`, `src/components/pwa-register.tsx`, `src/components/install-app.tsx`, `public/sw.js`, `public/offline.html`, `public/offline.js`, `public/icons/{icon-192,icon-512,icon-maskable-512,apple-touch-icon}.png`, `tests/pwa.test.ts`, `README_STAGE_38.md`

## Files modified
`src/providers.tsx`, `src/app/layout.tsx`, `src/app/earner/profile/page.tsx`, `src/app/advertiser/profile/page.tsx`, `next.config.mjs`

## Not changed
Backend, schema, API clients, authentication, session storage, financial logic, routes, navigation, security headers/CSP, the 430px shell.

## Checks actually executed
| Check | Result |
|---|---|
| `tests/pwa.test.ts` (8): real `sw.js` run in a sandbox: precache list; non-navigation requests ignored; online navigation passes through and stores nothing; offline navigation gets the offline page and nothing page-specific is cached; source has no `put`/storage/token code; manifest icons exist; offline page has no account data or inline script; registration production-only; `sw.js` no-cache header | 8 of 8 passed (stand-in runner, not real Vitest) |
| Syntax parse of all touched TS/TSX, `next.config.mjs`, `sw.js` | Passed |
| Icon image viewed | Looks correct |
| Typecheck, Vitest, lint, `next build`, real browser install, DevTools Application panel, Lighthouse PWA audit | **Not run** |

## Known limitations / to verify on a real production build
- Run `next build && next start`, open in Chrome: Application → Manifest shows no errors and installable; Service Workers shows `sw.js` active; Cache Storage holds only `boostora-offline-v1` with the three offline files.
- Go offline (DevTools) and open a page: the offline page appears; reconnect and "Try again" loads the real page. Sign in, view the wallet, go offline, reload: no wallet data is shown.
- Install, sign out, sign in as another role: no leftover state from the worker.
- Service workers need HTTPS (or localhost) in production.
- The offline page is a navigation fallback only; the app does not work offline and says so.
- If Stage 39 tightens CSP with nonces: `sw.js`, `offline.js` and the manifest are same-origin files and need no nonce; the theme script from Stage 36 still does.
- Rollback: remove `<PwaRegister />` from `providers.tsx` and ship an `sw.js` that unregisters itself (`self.registration.unregister()`), keeping the no-cache header.

## Recommendation
Run Stage 25A and verify Stages 26-38 together on a real build before Stage 39 (security hardening).
