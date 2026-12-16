# Stage 15 — Complete Admin System

1. `npm install`, then `npx prisma generate`
2. `npx prisma migrate dev --name stage15_admin_system` (adds `DEACTIVATED` status, `AccountStatusChange`, `PlatformSetting`)
3. `npx tsc --noEmit` and `npm test`
4. `npm run dev` (settings are loaded at start-up)

Try it: `GET /api/admin/users?status=PENDING_VERIFICATION` → `POST /api/admin/users/:id/status {"action":"ACTIVATE"}` → that earner can now sign in. `PATCH /api/admin/settings {"values":{"MIN_WITHDRAWAL_KOBO":1000000}}`, then a withdrawal below ₦10,000 is refused.

Details: `STAGE_15_SCOPE.md`. Overall state: `STATUS_REPORT.md`.
