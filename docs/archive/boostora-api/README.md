# Boostora API

This directory contains the Express + TypeScript + Prisma API and the dedicated background worker.

Use the repository-root documentation as the single source of truth:

- [`README.md`](../README.md) — project overview.
- [`SETUP_ON_LAPTOP.md`](../SETUP_ON_LAPTOP.md) — local development.
- [`DEPLOYMENT.md`](../DEPLOYMENT.md) — Neon and Render deployment.
- [`SECURITY.md`](../SECURITY.md) — security controls and operational requirements.
- [`CHANGELOG_AUDIT_FIXES.md`](../CHANGELOG_AUDIT_FIXES.md) — audit remediation file references.

The API uses opaque, database-backed HttpOnly cookie sessions for browser authentication. Advertiser API keys are a separate credential for `/api/v1`; they are not browser login tokens.
