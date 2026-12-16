# Stage 12 — Admin Campaign Approval & Advertiser Management

1. `npm install`, then `npx prisma generate`
2. `npx prisma migrate dev --name stage12_campaign_approval` (schema changed: `Task.campaignId`, new campaign event types). If your database came from an older stage, start fresh.
3. `npx tsc --noEmit` and `npm test`
4. `npm run dev`
5. Try the whole path: admin creates a pricing rule → fund an advertiser (`/api/financial/admin/manual-deposits`) → advertiser creates a campaign → `GET /api/admin/campaigns?status=PENDING_APPROVAL` → approve → an earner sees the task, submits proof → admin reviews the submission (`/api/admin/business/submissions/:id/review`) → campaign progress and spend update.

Details: `STAGE_12_SCOPE.md`. Overall state: `STATUS_REPORT.md`.
