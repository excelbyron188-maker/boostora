# Boostora — Stage 27: Welcome Experience and Authentication Presentation

## Status
Presentation-only changes applied. **Not verified by typecheck, tests, build or browser** (no dependency install possible here). Stage 25A gates remain outstanding.

## Baseline findings
- `/welcome` already existed (headline plus two buttons) but did not explain the two user journeys.
- Login, registration, forgot/reset password, email verification and account-state notices already had: password show/hide toggle, loading buttons, inline field errors, password checklist, resend-verification feedback, and non-revealing error text. These were left as they are.
- Account type picker used "I want to earn / I want to advertise" and had no arrow-key behaviour.

## Files modified
- `src/app/(auth)/welcome/page.tsx` — same headline, links and branding; added a one-line explanation, two journey cards (Earn, Advertise) and a subtle entrance animation (honours reduced motion via the Stage 26 global rule). Replaced the large decorative "B" tile (the logo already carries it).
- `src/components/auth/account-type-picker.tsx` — titles now "Earn with Boostora" / "Advertise with Boostora"; stronger selected state; radio-group keyboard support (arrows move and select, single tab stop). Values `EARNER` / `ADVERTISER`, props and registration payload unchanged.
- `src/components/auth/verify-email-panel.tsx` — the network-error state now offers "Back to sign in".
- `src/components/auth/password-input.tsx` — toggle hover contrast.

## Not changed
Auth API calls, validation rules, password rules, error-code handling, session provider, route guards, account-state logic, registration payload, backend, database.

## Checks actually executed
| Check | Result |
|---|---|
| TypeScript syntax parse of the 4 edited files | Passed, 0 syntax errors |
| Search of src and tests for the old picker titles | No other references |
| Typecheck, Vitest, lint, build, browser, responsive checks | **Not run** (no dependencies available) |

## To verify on a real build
Welcome at 320px width and 430px; register step 1 with keyboard only (Tab, arrows, Enter) and then continue to details with each type; sign-in still redirects by role; verify-email with a bad token and with a network error.

## Remaining Stage 27 ideas (not done)
Resend cooldown timer, caps-lock hint on password fields, auth screen visual polish beyond the shared tokens.

## Recommendation
Run Stage 25A, then re-verify Stages 26 and 27 together before Stage 28.
