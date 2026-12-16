# Boostora — Stage 33: Micro-interactions and Application Feedback

## Status
Implemented, frontend only. **Not verified by typecheck, Vitest, lint, build or browser** (no dependency install possible here). Stage 25A gates remain outstanding; Stages 26–33 have not been verified together on a real build.

## Baseline found (so nothing was rebuilt)
- Toasts: success/error/info, auto-dismiss, shown only after the awaited API call returns (checked at the existing call sites: campaign actions, bank accounts, withdrawals, password change).
- Buttons: `loading` already disables the button and sets `aria-busy`. A global `:focus-visible` ring and a global reduced-motion rule already exist (`globals.css`).
- `ConfirmDialog` already guards campaign cancel/stop, bank account removal and many admin actions; admin screens also have their own reason-aware dialog in `admin/kit.tsx`.
- Skeletons: `ListSkeleton` and `Loadable` (skeleton, then error with retry, never an endless skeleton). `EmptyState` and `ErrorState` are in use across screens.

## What changed
1. **Toasts** (`toast.tsx`, new `lib/toast-queue.ts`): added a **warning** kind (existing calls unaffected); an identical toast already on screen is not stacked again; timers are cleared on dismiss and on unmount (previously they could fire after the provider was gone); the dismiss button is now a 36px target. Durations: error 7 s, warning 6 s, others 4 s. Still at most three on screen.
2. **ConfirmDialog**: cannot be closed by Esc, the backdrop or the X while its request is running, so a second attempt cannot start by accident. New optional `children` slot for details. Existing usages are unchanged.
3. **Withdrawal request now asks first.** Pressing "Request withdrawal" validates as before, then shows the amount and destination account with "Yes, request it". The request, the idempotency key and the error handling are the same code as before, only moved into `send()`; the server remains the authority on duplicates and balance. Success toast still appears only after the server confirms; on failure the dialog closes and the existing inline error shows.
4. Withdrawals balance shows a skeleton instead of a bare "…" while loading.

## Deliberately not done
- **No sign-out confirmation.** Signing out is instantly reversible and harmless, and the directive says not to add dialogs for harmless actions. Say so if you want it.
- **No new shared table/card skeletons.** Unused components would be dead code; the existing list skeleton already serves lists. Remaining `"…"` placeholders on the earner home stat cards and the admin overview stat card were left, and are listed under limitations.
- No animation library and no new motion: existing transitions respect the global reduced-motion rule.
- No change to any financial calculation, endpoint, ledger, backend code or schema.

## Files created
`src/lib/toast-queue.ts`, `tests/toast-queue.test.ts`, `README_STAGE_33.md`

## Files modified
`src/components/ui/toast.tsx`, `src/components/ui/dialog.tsx` (ConfirmDialog only), `src/app/earner/wallet/withdrawals/page.tsx`

## Checks actually executed
| Check | Result |
|---|---|
| TypeScript syntax parse of the 5 new/edited files | Passed, 0 syntax errors |
| Ad-hoc Node run of the toast queue rules (dedupe, cap and dropped ids, durations) | Passed |
| New Vitest file `tests/toast-queue.test.ts` | Written, **not run** |
| Typecheck, existing tests, lint, build, browser, responsive | **Not run** |

## Known limitations
- Placeholder "…" values remain on the earner home stat cards (`app/earner/page.tsx`) and one admin overview card (`app/admin/page.tsx`); they should become skeletons in a later polish pass.
- Dedupe compares kind, title and text, so two different problems with identical wording will show once.
- The withdrawal confirmation adds one tap to a financial action by design. Double submission is still prevented by the idempotency key and the server, not just by the disabled button.
- A toast is not announced twice for a repeated identical message while the first is still visible.

## To verify on a real build
Withdrawal: valid amount → dialog shows right amount and bank → confirm → one request, one toast; Esc/backdrop/X during the request do nothing; a server error closes the dialog and shows the inline error; double-tap on confirm sends one request; retry after a network drop reuses the key. Toasts: trigger the same error three times (one toast), five different toasts (three shown), navigate away while one is showing (no console warning). Reduced-motion setting on. 320px width.

## Recommendation
Run Stage 25A and verify Stages 26–33 together before Stage 34 (search, filtering and admin productivity).
