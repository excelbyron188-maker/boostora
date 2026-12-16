#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

printf '\n== Boostora API dependencies ==\n'
cd "$ROOT/boostora-api"
npm ci

printf '\n== Generate the initial baseline if it is still missing ==\n'
npm run db:baseline

printf '\n== API Prisma, type, unit-test and build checks ==\n'
npm run check

printf '\n== API dependency audit (report-only) ==\n'
if npm audit --audit-level=high; then
  echo 'API dependency audit: no high/critical findings reported.'
else
  echo 'WARNING: API dependency audit reported findings; review npm audit output before production.'
fi

if [[ -n "${TEST_DATABASE_URL:-}" && "${BOOSTORA_ALLOW_TEST_DB_RESET:-}" == "YES" ]]; then
  printf '\n== PostgreSQL integration tests (isolated reset explicitly acknowledged) ==\n'
  npm run test:integration
else
  echo 'SKIP: PostgreSQL integration tests. Set TEST_DATABASE_URL to a separate disposable Neon branch and BOOSTORA_ALLOW_TEST_DB_RESET=YES; never use production.'
fi

printf '\n== Boostora web dependencies ==\n'
cd "$ROOT/boostora-web"
npm ci

printf '\n== Web type, unit-test and build checks ==\n'
npm run typecheck
npm test
npm run build

printf '\n== Web dependency audit (report-only) ==\n'
if npm audit --audit-level=high; then
  echo 'Web dependency audit: no high/critical findings reported.'
else
  echo 'WARNING: Web dependency audit reported findings; review npm audit output before production.'
fi

printf '\n== Repository static QA ==\n'
cd "$ROOT"
node scripts/qa-static.mjs

printf '\nPRE-DEPLOY CHECKS COMPLETED. Review any audit warnings and complete provider sandbox checks before enabling live money.\n'
