# Boostora — Stage 37: Responsive Experience and Desktop Refinement

## Status
Implemented as a small, class-only pass. **Not built, not run, not seen in a browser.** The sandbox had no npm access, so no typecheck, Vitest, lint, `next build` or breakpoint testing was possible. Stage 25A and the Stage 26-36 verification are still outstanding (see README_STAGE_36.md).

## Decision
The 430px earner/advertiser/auth shell was **kept unchanged**. A wider desktop layout for those roles needs a separate approval and was not requested. Only the admin area and shared components were touched.

## Static audit (reading the code, not running it)
- Admin header: fixed `h-16` plus `pt-safe` shrinks the usable height on notched devices; at 320px the logo, menu, search, bell, theme and account buttons need about 340px of a 288px row.
- Modal dialogs had no height limit, so a tall form could be cut off on a short screen.
- Right-hand drawers had no bottom safe-area padding.
- Admin drawer links were about 36px tall (touch target).
- Tables already scroll inside their own box (`overflow-x-auto`, `min-w-[560px]`); no change needed beyond scroll containment.
- Unchanged and fine on paper: admin sidebar at `lg`, `max-w-[1400px]` content, search dialog (`h-[85dvh]`), 52px bottom-nav targets.

## Files modified (classes/props only)
- `src/components/layout/admin-shell.tsx`: header height includes the safe-area inset; tighter gaps and padding under `sm`; compact logo; drawer links `py-2.5` (back to `py-2` at `lg`).
- `src/components/brand/logo.tsx`: new optional `compact` prop hides the name under 400px (tile and aria-label stay). Default behaviour unchanged.
- `src/components/ui/dialog.tsx`: modal gets `max-h-[calc(100dvh-2rem)]` and scrolls; right drawer bottom padding respects the safe area (min 1.25rem).
- `src/components/ui/table.tsx`: `overscroll-x-contain` on the scroll box.

Nothing created in code. No backend, schema, API, auth, financial, route or navigation changes. A copy of `src` before the edits was kept outside the project for diffing.

## Checks executed
| Check | Result |
|---|---|
| Syntax parse of the 4 edited files | Passed |
| Typecheck, Vitest, lint, build, browser/breakpoint tests (320/375/430/768/1280/1920) | **Not run** |

## Known limitations / to verify on a real build
- Admin header at 320px with all buttons visible; menu drawer; search dialog on a short screen.
- A tall modal (long confirm content) on a landscape phone scrolls rather than clips.
- Every admin table at 320-768px; sticky header over content; no horizontal page scroll.
- The `min-[400px]` and `h-[calc(...)]` classes rely on Tailwind 3.4 (lockfile says ^3.4.17).
- Earner/advertiser desktop layout: not started, awaiting a decision.

## Next
Run Stage 25A and the checks above, then decide on a wider earner/advertiser desktop layout.
