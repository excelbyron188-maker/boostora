# Boostora — Stage 40: Email, Payments and Payout Integration Readiness

## Status
Readiness assessment plus inert, tested building blocks. **No external provider is connected, named or enabled.** Defaults `EMAIL_PROVIDER=console`, `PAYMENT_PROVIDER=none`, `PAYOUT_PROVIDER=none` are unchanged. Stage 25A is still outstanding.

## Implemented
1. `boostora-api/src/lib/payment-rules.ts`: HMAC raw-body signature check, exact payment-vs-order check, deterministic credit reference. Imported by nothing yet.
2. `productionWarnings` (`lib/prod-checks.ts`) and a start-up notice (`config/env.ts`) when production has no real email provider.
3. `PROVIDER_READINESS_STAGE_40.md`: findings, required schema (not applied), webhook design, test list, owner questions.

## Files created
`boostora-api/src/lib/payment-rules.ts`, `boostora-api/tests/payment-rules.test.ts`, `PROVIDER_READINESS_STAGE_40.md`, `README_STAGE_40.md`

## Files modified
`boostora-api/src/lib/prod-checks.ts`, `boostora-api/src/config/env.ts`

## Not changed
Frontend, Prisma schema, routes, registry, contracts, authentication, wallet/ledger/withdrawal logic, deposits (still admin-confirmed).

## Checks executed
| Check | Result |
|---|---|
| `tests/payment-rules.test.ts` (9) on a minimal stand-in runner | 9 of 9 passed |
| Syntax parse of touched files | Passed |
| Confirmed no file imports `payment-rules.ts` | 0 imports |
| Real Vitest, backend typecheck, build, any provider sandbox test | **Not run** |

## Known limitations
- The start-up notice runs on every production start until a real email provider exists; that is intended.
- `productionWarnings` treats only `smtp` or `provider` as real; update it when an adapter is added.
- Rollback: restore the two modified files; delete the new files.

## Recommendation
All roadmap stages are now covered, but Stage 25A (install, typecheck, build, migrations, full tests, browser walkthrough) has never been completed for Stages 26-40. Do that next, before any deployment or provider work.
