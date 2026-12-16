# Stage 11 — Campaign & Order Management

1. `npm install`, then `npx prisma generate`
2. `npx prisma migrate dev --name stage11_campaign_management` (schema changed: new `STOPPED` status, `CampaignEvent` and `RefundRequest` tables, new `Campaign` columns). If your database came from an older stage, start from a fresh one.
3. Add `REFUND_WINDOW_DAYS=7` to your `.env` (optional, defaults to 7).
4. `npm test` runs `tests/campaign-rules.test.ts`.
5. `npm run dev`

Details: `STAGE_11_SCOPE.md`. Overall state: `STATUS_REPORT.md`.
