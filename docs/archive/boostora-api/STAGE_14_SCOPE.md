# Boostora Stage 14 — Admin Task Review & Fraud Monitoring

All endpoints below are under `/api/admin/review` and are **admin-only** (checked on the server for every request).
Money rules are unchanged: a task reward is credited once, only when an admin approves (`TASK-<submissionId>` in the ledger).

## What the fraud checks are (and are not)
Simple, explainable rules in `src/lib/fraud-rules.ts`. They run right after an earner submits and raise a **flag** for an admin to look at. A flag is not a verdict. **Nothing is suspended, banned or rejected automatically, and there is no AI or machine learning.** Thresholds are in `.env`.

| Flag | Severity | Raised when |
|---|---|---|
| `SCREENSHOT_REUSED_BY_OTHER_USER` | HIGH | the identical image file (SHA-256) was sent by a different earner, on any task |
| `SCREENSHOT_REUSED_ACROSS_TASKS` | MEDIUM | the same earner used the same image on a different task |
| `REJECTED_PROOF_RESENT` | MEDIUM | the earner re-sent the image/link/username already rejected for this task |
| `LINK_SHARED` | MEDIUM | the same proof link was sent by a different earner |
| `USERNAME_SHARED` | MEDIUM | the same username was claimed by a different earner on the same platform |
| `USERNAME_NOT_REGISTERED` | LOW | the earner has registered accounts on that platform but not this username |
| `FAST_SUBMISSION` | LOW | proof sent within `FRAUD_FAST_SECONDS` (20) of Start |
| `HIGH_VELOCITY` | MEDIUM | `FRAUD_VELOCITY_PER_HOUR` (15) or more submissions in an hour |
| `REPEATED_REJECTIONS` | MEDIUM | `FRAUD_REJECTIONS_7D` (5) or more rejections in 7 days and more than half of reviewed |
| `SHARED_IP` | MEDIUM | `FRAUD_SHARED_IP_USERS` (3) or more earners submitted from one IP in 24 hours |
| `ADMIN_FRAUD_SUSPECTED` | HIGH | a reviewer rejected with code `FRAUD_SUSPECTED` (recorded as already CONFIRMED) |

Limits to know: it only sees exact matches (a re-cropped or edited screenshot is a different file); shared IPs include families, offices and mobile networks, so that flag is a prompt, not proof; the detector cannot tell whether the task was really done — the reviewer still looks at the evidence. A flag stores the IP only for admins and the IP is also kept on the submission for this monitoring.

Each submission carries `riskScore` (OPEN + CONFIRMED flags: LOW 1, MEDIUM 3, HIGH 6; dismissed flags do not count) and a level `NONE / LOW (1-2) / MEDIUM (3-5) / HIGH (6+)`. Earners never see flags, scores or IPs.

## Review queue
- `GET /queue` — default PENDING, oldest first. Filters: `status`, `platform`, `taskId`, `userId`, `flagged`, `riskLevel`, `q` (earner username/email or task title), `sort=oldest|newest|risk`, `page`, `limit`. Returns top flags, flag count, risk level, proof summary, minutes waiting, and `stats` (pending total / flagged).
- `GET /submissions/:id` — full evidence: screenshot (`imageUrl` is `/api/uploads/<key>`, readable by admins with their token), link, username, task requirements, flags, the earner's risk profile, their other attempts on this task, the same proof used elsewhere (other submissions and earners), other earners on the same IP in 24 h, and the audit trail.
- `POST /submissions/:id/decision` — `{ decision: "APPROVE" | "REJECT", reason, reasonCode, blockResubmission?, acknowledgeFlags? }`.
  - Reject needs `reason` and `reasonCode` (`INVALID_PROOF, DUPLICATE_PROOF, WRONG_ACCOUNT, TASK_NOT_COMPLETED, LOW_QUALITY, FRAUD_SUSPECTED, OTHER`). The earner is told the reason and how many attempts they have left.
  - **Resubmission:** a rejected earner may try again until `MAX_SUBMISSION_ATTEMPTS`. `blockResubmission: true` makes the rejection final for that task.
  - **Approve** is refused (`ACKNOWLEDGEMENT_REQUIRED`) while the submission has an unresolved HIGH flag or the earner is restricted, unless `acknowledgeFlags: true` is sent (the flag ids are written to the audit log). It is refused outright (`CONFIRMED_FLAG`) if a flag was confirmed as fraud.
  - The older `PATCH /api/admin/business/submissions/:id/review` still works and uses the same code.

## Flags
- `GET /flags` (filters `status` default OPEN, `severity`, `type`, `userId`, `submissionId`), `GET /flags/:id` (with matching submissions).
- `PATCH /flags/:id` — `{ action: "CONFIRM" | "DISMISS", note }` (a note is required to dismiss). Only OPEN flags can be resolved, once. The earner is not notified.

## Earner restriction
- `GET /users/:id/risk` — submission counts, 7-day rejection rate, invalid-evidence rejections, flag counts, restriction history, pending withdrawals, other earners on the same IPs (30 days).
- `POST /users/:id/restrict` `{ reason, flagIds? }` / `POST /users/:id/unrestrict` `{ note }` — earners only; ACTIVE ↔ RESTRICTED.
- A **RESTRICTED** earner can sign in and see wallet and history, but cannot start tasks, submit proof, upload screenshots, add bank accounts or request withdrawals (`ACCOUNT_RESTRICTED`). Their pending submissions and withdrawals are **not** changed automatically; an admin decides each. Suspend/ban/deactivate belong to Stage 15.

## Monitoring
- `GET /monitor/summary` — open flags by severity and type, pending/flagged/high-risk submissions, restricted earners, last-7-day activity.
- `GET /monitor/duplicates?kind=screenshot|link|username|ip&days=30&minUsers=2` — values used by several different earners, with who and sample submissions.
- `GET /monitor/invalid-evidence?days=30&minCount=2` — earners with repeated rejections coded INVALID_PROOF / DUPLICATE_PROOF / WRONG_ACCOUNT / FRAUD_SUSPECTED.

## Audit
Every decision, flag resolution, restriction and lift writes an audit record. `GET /api/admin/audit-logs` now filters by `action`, `entityType`, `entityId`, `actorId`, `from`, `to` and returns totals. `/api/admin/overview` adds `openFraudFlags`, `flaggedPendingSubmissions`, `restrictedEarners`.

## Also changed
- Earner submission responses now list only safe fields (no risk score, no IP).
- Submissions store `submittedIp`, `reviewCode`, `blocksResubmission`, `riskScore` (new columns).
- Login and the auth check accept RESTRICTED accounts; the new `requireUnrestricted` guard blocks the actions above.

## Not done / not verified
- **Not compiled and not run against PostgreSQL.** This environment had no npm access (no `node_modules`), so `tsc`, `prisma generate` and the migration have not run. Executed: 41 unit checks (15 campaign, 10 task, 16 fraud) through a stand-in for vitest, a syntax check of all 44 files, and a schema relation check. The raw SQL in `/monitor/duplicates`, the filtered relation counts in `/queue` and all routes are untested.
- Detection is rule-based on exact matches only. No image similarity, no device fingerprinting, no automatic restriction.
- Flags are only created when a submission is made; older submissions are not back-scanned.
- Admin screens are Stage 20. No frontend.
