# Boostora

Boostora is a Nigerian two-sided platform where advertisers fund campaigns and earners complete social-media engagements for rewards.

The current platform catalogue supports 15 named social networks: Instagram, Facebook, TikTok, YouTube, X, Snapchat, Telegram, Threads, WhatsApp, LinkedIn, Pinterest, Reddit, Twitch, Discord and WeChat. The database also retains separate `MUSIC` and `OTHER` categories for non-network or special cases.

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

## Deployment readiness notes

- The initial Prisma baseline is present at `boostora-api/prisma/migrations/0_init/migration.sql`, alongside the incremental migration chain. Do not regenerate or replace it casually; verify it against `baseline-schema.prisma` and a disposable blank database before any fresh-database deployment.
- Google registrations using a verified Google email are created as active accounts and can sign in immediately. Standard email/password registrations retain their separate verification and activation workflow.
- The Render Blueprint defines three services: API, background worker and web. `autoDeploy` is disabled, so deploys are manual unless the service setting is changed.

## Verification status

The latest GitHub Actions run on `main` (20 December 2026, run #91) completed successfully for the repository CI checks. This does not replace a staging migration/drift check, live provider sandbox acceptance, browser testing on real devices or post-deploy operational checks. Do not enable live Korapay payments or payouts until sandbox acceptance is complete.
