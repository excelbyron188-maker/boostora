# Stage 13 — Task Marketplace & Submission Refinement

1. `npm install`, then `npx prisma generate`
2. Add the new settings to `.env` if you want to change defaults (see `.env.example`: `UPLOAD_DIR`, `MAX_UPLOAD_BYTES`, `TASK_MIN_SECONDS`, `TASK_START_WINDOW_MINUTES`, `MAX_SUBMISSION_ATTEMPTS`)
3. `npx prisma migrate dev --name stage13_tasks_and_uploads`
4. Only if the database already had tasks/submissions: `npm run tasks:recount`
5. `npx tsc --noEmit` and `npm test`
6. `npm run dev`

Try it: earner `POST /api/tasks/:id/start` → wait 10 s → `POST /api/uploads` (raw image) → `POST /api/tasks/:id/submit` `{ "proofFileKey": "<key>" }` → admin reviews at `/api/admin/business/submissions/:id/review`.

Details: `STAGE_13_SCOPE.md`. Overall state: `STATUS_REPORT.md`.
