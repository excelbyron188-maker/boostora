# Boostora Stage 13 — Task Marketplace & Submission Refinement

Earner endpoints are under `/api/tasks` (earner accounts only) and `/api/uploads`. Money rules from earlier stages are unchanged: a reward is credited only when an admin approves, once (`TASK-<submissionId>`).

## Workflow
Browse → task details → **Start** → open the target and do the activity → return → **upload screenshot / enter username / paste link** → Submit → PENDING → admin approves or rejects. A rejected earner may try again (new Start, new proof) up to `MAX_SUBMISSION_ATTEMPTS` (default 3; cancelled attempts do not count).

## Marketplace
- `GET /api/tasks` — filters: `q` (title/instructions; `search` still works), `platform`, `engagementType`, `minRewardKobo`, `maxRewardKobo`, `sort` (`newest|reward_desc|reward_asc|expiring`), `hideFull` (default true: no tasks without spots), `hideMine` (hide tasks I already have pending/approved), `page`, `limit`. Each task shows `spotsLeft`, `proofRequirements` and `myStatus` (`NOT_STARTED|STARTED|PENDING|APPROVED|REJECTED|CANCELLED`).
- `GET /api/tasks/categories` — open tasks per platform + engagement type with lowest/highest reward.
- `GET /api/tasks/:id` — full details, my attempts left, whether I can start (and why not), my current start (earliest submit time, expiry), my submissions for this task with rejection reasons.
- `POST /api/tasks/:id/start` — records the start. Pressing Start again while valid keeps the original time. A start lasts `TASK_START_WINDOW_MINUTES` (default 120).
- Spots: pending and approved submissions hold a spot; rejected and cancelled ones give it back (`Task.takenCount`, updated in the same transactions).

## Proof
Task `proofType`: `SCREENSHOT`, `USERNAME`, `LINK`, `SCREENSHOT_OR_USERNAME` (default), `ANY`. Admin sets it when creating a task (validated). The server checks the proof matches.
- **Screenshot upload**: `POST /api/uploads` with the raw image as the body and `Content-Type: image/png|image/jpeg|image/webp` (max `MAX_UPLOAD_BYTES`, default 2 MB). The type is verified from the file's bytes (a renamed file or SVG is refused). Returns `key`; send it as `proofFileKey`. Re-uploading the same image returns the same key. Limits: 30 uploads/hour/IP, 50/day/earner. Stored on the server's disk in `UPLOAD_DIR` under random names. `GET /api/uploads/:key` shows an image to its owner or an admin only.
- **Username proof**: `proofText` = the username (a leading @ and capitals are ignored).
- **Link proof**: `proofUrl` must be https and on the task's platform; tracking parameters (utm, fbclid, igsh…) and trailing slashes are ignored when comparing.
- **Duplicate detection** (per task, against other pending/approved submissions): same screenshot file (SHA-256, so a re-saved copy under another name is caught), same normalized link, same username. Also: the screenshot must belong to the submitting earner.
- **Minimum wait**: proof cannot be submitted sooner than `TASK_MIN_SECONDS` (default 10) after Start. This is a basic speed check, not fraud detection.

## History and cancel
- `GET /api/tasks/me/submissions` (filters `status`, `taskId`, `platform`), `GET /api/tasks/me/submissions/:id`, `GET /api/tasks/me/summary` (counts, approved total, pending total — pending is not spendable).
- `POST /api/tasks/submissions/:id/cancel` — only while PENDING; frees the spot. If the task came from a campaign that was already stopped, the advertiser funds held for it are released.

## Expiry
Expired tasks disappear from lists immediately; a job every 5 minutes archives expired **hand-made** tasks (campaign tasks follow their campaign). Pending submissions on an expired task can still be reviewed.

## Also changed
Admin rejection now returns the spot. Admin task creation validates `proofType`.

## Not done / not verified
- **Not compiled and not run against PostgreSQL.** Executed: 25 unit checks (`tests/campaign-rules.test.ts`, `tests/task-rules.test.ts`, through a stand-in for vitest), a syntax check, a schema consistency check. The routes, the migration, file upload and the field-comparison filter (`takenCount < requiredQuantity`) have not been run; if `tsc` objects to that filter, tell me and I will switch it to a raw query.
- Uploads live on the server disk: no virus scanning, no image re-encoding, no cleanup of unused files, not suitable for several servers. Cloud storage is a Stage 24 decision.
- Admin screenshot review UI is Stage 20; fraud flags, repeat-screenshot-across-tasks and speed patterns are Stage 14.
- Existing databases: run `npm run tasks:recount` once after migrating (a fresh database needs nothing).
- No frontend; rate limits only on uploads.
