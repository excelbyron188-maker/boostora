# Boostora

Boostora is a Nigerian two-sided platform where advertisers fund campaigns and earners complete social-media engagements for rewards.

## Project structure

- `boostora-api/` — Express, TypeScript, Prisma and PostgreSQL backend; includes the dedicated background worker.
- `boostora-web/` — Next.js App Router, React and Tailwind frontend.
- `render.yaml` — Render API, worker and web services.
- `scripts/` — static QA and repository tooling.

## Start here

1. Follow [`SETUP_ON_LAPTOP.md`](SETUP_ON_LAPTOP.md) for local development.
2. Follow [`DEPLOYMENT.md`](DEPLOYMENT.md) for Neon, custom domains, Render environment variables, migrations and launch checks.
3. Read [`SECURITY.md`](SECURITY.md) before enabling live money movement.
4. Review [`CHANGELOG_AUDIT_FIXES.md`](CHANGELOG_AUDIT_FIXES.md) for the audit-fix file map.

## Important deployment blocker

The committed migration chain currently has incremental migrations but the initial `boostora-api/prisma/migrations/0_init/migration.sql` baseline is not present in this source package. A fresh database cannot be deployed until that migration is generated from `boostora-api/prisma/baseline-schema.prisma`, reviewed and committed. Follow the exact procedure in [`DEPLOYMENT.md`](DEPLOYMENT.md); do not point a fresh install at a live database before the blank-database and schema-drift checks are clean.

## Verification status

This handover contains source changes and test additions, but the project has not been run in this environment. Run the commands in the deployment runbook on your machine and resolve every failure before deploying. Do not enable live Korapay payments or payouts until sandbox acceptance is complete.
