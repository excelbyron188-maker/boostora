# Stage 14 — Admin Task Review & Fraud Monitoring

1. `npm install`, then `npx prisma generate`
2. New optional settings in `.env`: `FRAUD_FAST_SECONDS`, `FRAUD_VELOCITY_PER_HOUR`, `FRAUD_REJECTIONS_7D`, `FRAUD_SHARED_IP_USERS` (defaults in `.env.example`)
3. `npx prisma migrate dev --name stage14_fraud_review` (adds FraudFlag, AccountRestriction, four columns on TaskSubmission, enums). Existing submissions keep riskScore 0.
4. `npx tsc --noEmit` and `npm test`
5. `npm run dev`

Try it: as an earner submit proof twice with the same screenshot from two accounts → the second shows up in `GET /api/admin/review/queue?flagged=true` with a HIGH flag → open `/submissions/:id` → try `decision` APPROVE (refused until acknowledged) → REJECT with `reasonCode` → `POST /users/:id/restrict`.

Details: `STAGE_14_SCOPE.md`. Overall state: `STATUS_REPORT.md`.
