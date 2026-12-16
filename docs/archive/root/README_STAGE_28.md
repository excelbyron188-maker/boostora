# Boostora — Stage 28: Contextual Onboarding and Getting Started

## Status
Implemented as isolated additions. **Not verified by typecheck, tests, build or browser** (no dependency install possible here). Stage 25A gates remain outstanding.

## Design decisions
- **No database or API change.** Nothing was added to the Prisma schema or backend. Every step's completion comes from endpoints the dashboards already call or that already exist.
- **Persistence.** Only screen preferences (card dismissed, tour finished, which "have a look" steps were opened) are kept in this browser's `localStorage`, under `boostora.onboarding.v1.<userId>`. Limitation: it does not follow the person to another browser or device, and clearing site data shows the card again. If cross-device persistence is wanted, that needs a schema change and your approval.
- **No fake completion.** Steps are marked done only from real data, or (for pure "go and look" steps) when the person actually opened the link. While data is loading or failed, a step shows as not done and the card waits for loading to finish before appearing.

## Steps shown
Earner: Verify a social account (only when the platform requires one; done = a verified platform exists), See what tasks are available (done when opened), Submit your first task (done = any submission exists), Add a bank account (optional; done = one exists).
Advertiser: Add funds to your wallet (done = available balance above zero or funds already committed), See how campaigns work (done when opened), Create your first campaign (done = at least one campaign exists).
"Complete profile" was not included: the API exposes no profile-completeness data, and inventing it was ruled out.

## Behaviour
- Card is dismissible (X) and hides itself when every step is done. Nothing is required; no route is blocked.
- Optional 1-minute tour of the bottom navigation: non-modal (no overlay, no focus trap), Skip tour button and Escape both close it, Back/Next/Done, highlights the nav item being described. Finishing or skipping marks it seen so the button disappears.
- Respects reduced motion via the Stage 26 global rule.

## Files created
`src/lib/onboarding.ts`, `src/components/onboarding/getting-started.tsx`, `src/components/onboarding/tour.tsx`, `tests/onboarding.test.ts`, `README_STAGE_28.md`

## Files modified
`src/app/earner/page.tsx` (adds one `getBankAccounts` call, the steps list and the card), `src/app/advertiser/page.tsx` (steps list and the card). No existing section was removed or reordered.

## Checks actually executed
| Check | Result |
|---|---|
| TypeScript syntax parse of all 6 new/edited files | Passed, 0 syntax errors |
| New Vitest file (`tests/onboarding.test.ts`) | Written, **not run** |
| Typecheck, existing tests, lint, build, browser, responsive | **Not run** |

## To verify on a real build
New earner and new advertiser accounts show the card; completing each step ticks it only after real data changes; dismiss persists after refresh; tour works at 320px, nothing is hidden behind it, Escape closes it; a different account on the same browser gets its own state; API failure on bank accounts does not break the dashboard; earner without a social-account requirement does not see that step.

## Known limitations
Browser-local persistence (above). The tour only covers bottom-nav items; it cannot be restarted once finished or skipped. The earner dashboard makes one extra request (bank accounts).

## Recommendation
Run Stage 25A, then verify Stages 26-28 together before Stage 29.
