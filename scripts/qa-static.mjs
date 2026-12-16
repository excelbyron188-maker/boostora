#!/usr/bin/env node
/**
 * Dependency-free structural QA for the Boostora monorepo.
 * This does not replace Vitest, TypeScript typechecking, Prisma validation,
 * HTTP integration tests, browser tests, or PostgreSQL concurrency tests.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const checks = [];
const warnings = [];
const fail = (name, detail = '') => checks.push({ name, ok: false, detail });
const pass = (name, detail = '') => checks.push({ name, ok: true, detail });
const warn = (name, detail = '') => warnings.push({ name, detail });
const readJson = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const walk = (dir) => {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? walk(path) : [path];
  });
};

for (const [label, path] of [['API manifest', 'boostora-api/package.json'], ['Web manifest', 'boostora-web/package.json']]) {
  try { const pkg = readJson(path); pass(`${label} parses`, `${pkg.name} ${pkg.version}`); }
  catch (error) { fail(`${label} parses`, error.message); }
}

const required = [
  'boostora-api/src/server.ts', 'boostora-api/prisma/schema.prisma',
  'boostora-api/scripts/smoke.mjs', 'boostora-web/src/app/layout.tsx',
  'boostora-web/src/app/(public)/page.tsx', 'boostora-web/src/app/earner/page.tsx',
  'boostora-web/src/app/advertiser/page.tsx', 'boostora-web/src/app/admin/page.tsx',
  'docs/archive/root/README_STAGE_23_REVIEW.md', 'docs/archive/root/README_STAGE_24.md', 'docs/archive/root/README_STAGE_4.md',
  'boostora-api/src/services/korapay-payouts.ts', 'boostora-api/src/lib/payout-rules.ts',
  'boostora-api/prisma/migrations/202612140004_korapay_payouts/migration.sql',
  'boostora-web/src/app/advertiser/wallet/withdrawals/page.tsx',
];
for (const file of required) existsSync(join(root, file)) ? pass(`Required file: ${file}`) : fail(`Required file: ${file}`);

const apiPkg = readJson('boostora-api/package.json');
const webPkg = readJson('boostora-web/package.json');
for (const [name, pkg] of [['API', apiPkg], ['Web', webPkg]]) {
  for (const script of ['test', 'typecheck', 'build']) {
    if (pkg.scripts?.[script]) pass(`${name} script exists: ${script}`);
    else fail(`${name} script exists: ${script}`);
  }
}

const apiLock = existsSync(join(root, 'boostora-api/package-lock.json'));
const webLock = existsSync(join(root, 'boostora-web/package-lock.json'));
apiLock ? pass('API lockfile exists') : warn('API lockfile missing', 'API dependency versions are not reproducibly locked.');
webLock ? pass('Web lockfile exists') : warn('Web lockfile missing', 'Web dependency versions are not reproducibly locked.');
const migrations = walk(join(root, 'boostora-api/prisma/migrations')).filter((p) => p.endsWith('migration.sql'));
migrations.length ? pass('Prisma migrations present', `${migrations.length} SQL migration(s)`) : warn('Prisma migrations missing', 'A schema file alone does not create or upgrade a database.');

const routeFiles = walk(join(root, 'boostora-api/src/routes')).filter((p) => p.endsWith('.routes.ts'));
const apiTests = walk(join(root, 'boostora-api/tests')).filter((p) => p.endsWith('.test.ts'));
const webTests = walk(join(root, 'boostora-web/tests')).filter((p) => p.endsWith('.test.ts'));
pass('API route modules discovered', `${routeFiles.length} route module(s)`);
pass('API unit-test files discovered', `${apiTests.length} file(s)`);
pass('Web unit-test files discovered', `${webTests.length} file(s)`);

const apiSource = walk(join(root, 'boostora-api/src')).filter((p) => p.endsWith('.ts'));
const webSource = walk(join(root, 'boostora-web/src')).filter((p) => /\.tsx?$/.test(p));
pass('Backend TypeScript source discovered', `${apiSource.length} file(s)`);
pass('Frontend TypeScript/TSX source discovered', `${webSource.length} file(s)`);

const stage24 = readFileSync(join(root, 'docs/archive/root/README_STAGE_24.md'), 'utf8');
if (stage24.includes('No live third-party provider is connected')) pass('Stage 24 provider boundary documented');
else warn('Stage 24 provider boundary', 'Could not confirm provider-neutral integration note.');

const payoutService = readFileSync(join(root, 'boostora-api/src/services/korapay-payouts.ts'), 'utf8');
const payoutRules = readFileSync(join(root, 'boostora-api/src/lib/payout-rules.ts'), 'utf8');
const financialRoutes = readFileSync(join(root, 'boostora-api/src/routes/financial.routes.ts'), 'utf8');
const payoutSchema = readFileSync(join(root, 'boostora-api/prisma/schema.prisma'), 'utf8');
if (payoutService.includes('processKorapayPayoutWebhook') && payoutService.includes('reconcileDueKorapayPayouts')) pass('Korapay payout webhook and scheduled reconciliation present');
else fail('Korapay payout webhook and scheduled reconciliation present');
if (payoutService.includes('Never retry a payout POST') && payoutRules.includes('payoutSubmissionOutcome')) pass('Ambiguous payout outcomes are held for reconciliation');
else fail('Ambiguous payout outcomes are held for reconciliation');
if (financialRoutes.includes('AccountType.EARNER, AccountType.ADVERTISER') && financialRoutes.includes('/admin/withdrawals/:id/payout')) pass('Shared earner/advertiser withdrawals and admin payout route present');
else fail('Shared earner/advertiser withdrawals and admin payout route present');
if (payoutSchema.includes('providerReference String? @unique') && payoutSchema.includes('payoutState')) pass('Withdrawal payout state and unique provider reference are modeled');
else fail('Withdrawal payout state and unique provider reference are modeled');


const cloudinary = readFileSync(join(root, 'boostora-api/src/integrations/providers/cloudinary-storage.ts'), 'utf8');
const proofCleanup = readFileSync(join(root, 'boostora-api/src/services/proof-cleanup.ts'), 'utf8');
const taskRoutes = readFileSync(join(root, 'boostora-api/src/routes/tasks.routes.ts'), 'utf8');
const uploadRoutes = readFileSync(join(root, 'boostora-api/src/routes/uploads.routes.ts'), 'utf8');
const storageRules = readFileSync(join(root, 'boostora-api/src/lib/storage-rules.ts'), 'utf8');
const stage6Migration = 'boostora-api/prisma/migrations/202612140006_stage6_proof_cleanup_concurrency/migration.sql';
if (cloudinary.includes('/authenticated/upload') && cloudinary.includes('/authenticated/destroy') && cloudinary.includes('type: "authenticated"')) pass('Cloudinary authenticated REST upload/read/delete adapter present');
else fail('Cloudinary authenticated REST upload/read/delete adapter present');
if (existsSync(join(root, stage6Migration)) && payoutSchema.includes('deletingAt DateTime?')) pass('Stage 6 deletion lease migration and Prisma field present');
else fail('Stage 6 deletion lease migration and Prisma field present');
if (taskRoutes.includes('FOR UPDATE') && proofCleanup.includes('FOR UPDATE') && proofCleanup.includes('deletingAt: leaseAt')) pass('Proof attachment and deletion serialize on the same database row');
else fail('Proof attachment and deletion serialize on the same database row');
if (proofCleanup.includes('proofFileKey: null') && proofCleanup.includes('storageRef: null') && proofCleanup.includes('proofFileHash')) pass('Finalized proof references are cleared while SHA-256 fingerprints are retained');
else fail('Finalized proof references are cleared while SHA-256 fingerprints are retained');
if (storageRules.includes('canClaimProofDeletion') && storageRules.includes('isUploadUsable')) pass('Proof deletion lease and attach eligibility rules present');
else fail('Proof deletion lease and attach eligibility rules present');
if (uploadRoutes.includes('rec.deletingAt')) pass('Uploads in deletion state cannot be retrieved');
else fail('Uploads in deletion state cannot be retrieved');

// Stage 7 — wallet, bank accounts, withdrawals and financial ledger.
const financialService = readFileSync(join(root, 'boostora-api/src/services/financial.ts'), 'utf8');
const financialRules = readFileSync(join(root, 'boostora-api/src/lib/financial-rules.ts'), 'utf8');
const bankCrypto = readFileSync(join(root, 'boostora-api/src/lib/crypto.ts'), 'utf8');
const bankService = readFileSync(join(root, 'boostora-api/src/services/bank-crypto.ts'), 'utf8');
const walletRoutes = readFileSync(join(root, 'boostora-api/src/routes/wallet.routes.ts'), 'utf8');
const bankUi = readFileSync(join(root, 'boostora-web/src/app/earner/wallet/bank-accounts/page.tsx'), 'utf8');
const withdrawalUi = readFileSync(join(root, 'boostora-web/src/app/earner/wallet/withdrawals/page.tsx'), 'utf8');
const adminWithdrawalUi = readFileSync(join(root, 'boostora-web/src/app/admin/withdrawals/page.tsx'), 'utf8');
if (financialRoutes.includes('/bank-accounts') && financialRoutes.includes('/withdrawals') && financialRoutes.includes('/admin/financial-summary') && financialRoutes.includes('/admin/manual-deposits')) pass('Stage 7 financial API endpoints present');
else fail('Stage 7 financial API endpoints present');
if (bankCrypto.includes('aes-256-gcm') && bankCrypto.includes('getAuthTag') && bankCrypto.includes('setAuthTag') && bankService.includes('encryptWithKey') && bankService.includes('decryptWithKey')) pass('Bank account numbers use authenticated AES-256-GCM encryption');
else fail('Bank account numbers use authenticated AES-256-GCM encryption');
if (financialRoutes.includes('Idempotency-Key') && financialRoutes.includes('userId_idempotencyKey') && financialService.includes('lockUser')) pass('Withdrawals require idempotency and serialize per-user balance reservations');
else fail('Withdrawals require idempotency and serialize per-user balance reservations');
if (payoutService.includes('await lockUser(tx, owner.userId)') && payoutService.includes('WITHDRAWAL') && payoutService.includes('Never retry a payout POST')) pass('Verified payout debit is serialized and never blindly retried');
else fail('Verified payout debit is serialized and never blindly retried');
if (financialRoutes.includes('MAX_KOBO_AMOUNT') && financialRules.includes('MAX_KOBO_AMOUNT = 2_000_000_000')) pass('Kobo amounts are bounded to safe Prisma Int storage');
else fail('Kobo amounts are bounded to safe Prisma Int storage');
if (financialRules.includes('calculateFinancialPosition') && financialRules.includes('BigInt') && financialRules.includes('Number.MAX_SAFE_INTEGER')) pass('Wallet balance calculation uses checked integer arithmetic');
else fail('Wallet balance calculation uses checked integer arithmetic');
if (walletRoutes.includes('feeKobo: true') && financialRoutes.includes('feeKobo: true')) pass('Wallet and admin summaries include reserved withdrawal fees');
else fail('Wallet and admin summaries include reserved withdrawal fees');
if (bankUi.includes('resolveBankAccount') && bankUi.includes('addBankAccount') && withdrawalUi.includes('requestWithdrawal') && adminWithdrawalUi.includes('initiateWithdrawalPayout')) pass('Earner bank/withdrawal and admin payout screens are wired');
else fail('Earner bank/withdrawal and admin payout screens are wired');
if (existsSync(join(root, 'boostora-api/tests/financial-rules.test.ts')) && existsSync(join(root, 'boostora-api/tests/bank-crypto.test.ts'))) pass('Stage 7 financial arithmetic and bank encryption tests present');
else fail('Stage 7 financial arithmetic and bank encryption tests present');

// Stage 8 — referral attribution, commission settlement, and social account review.
const referralRoutes = readFileSync(join(root, 'boostora-api/src/routes/referrals.routes.ts'), 'utf8');
const socialRoutes = readFileSync(join(root, 'boostora-api/src/routes/social-accounts.routes.ts'), 'utf8');
const referralService = readFileSync(join(root, 'boostora-api/src/services/referrals.ts'), 'utf8');
const authRoutes = readFileSync(join(root, 'boostora-api/src/routes/auth.routes.ts'), 'utf8');
const stage8Migration = 'boostora-api/prisma/migrations/202612140007_stage8_referrals_social/migration.sql';
if (authRoutes.includes('INVALID_REFERRAL_CODE') && authRoutes.includes('tx.referral.create') && referralRoutes.includes('/validate/:code')) pass('Stage 8 referral validation and atomic registration attribution present');
else fail('Stage 8 referral validation and atomic registration attribution present');
if (referralService.includes('calculateCommissionKobo') && referralService.includes('source_sourceEntityId') && referralRoutes.includes('REFCOM-${commission.id}')) pass('Referral commissions are idempotent and paid through a unique wallet ledger reference');
else fail('Referral commissions are idempotent and paid through a unique wallet ledger reference');
if (referralRoutes.includes('lockUser(tx, commission.referrerId)') && referralRoutes.includes('status: "PENDING"')) pass('Referral commission settlement is serialized and guarded against double payment');
else fail('Referral commission settlement is serialized and guarded against double payment');
if (socialRoutes.includes('MAX_ACCOUNTS_PER_USER = 10') && socialRoutes.includes('MAX_SUBMISSIONS_PER_ACCOUNT = 3') && socialRoutes.includes('REJECTION_REASON_REQUIRED')) pass('Social account limits, resubmissions, and administrator rejection reasons present');
else fail('Social account limits, resubmissions, and administrator rejection reasons present');
if (existsSync(join(root, stage8Migration)) && readFileSync(join(root, stage8Migration), 'utf8').includes('CREATE UNIQUE INDEX')) pass('Stage 8 PostgreSQL cross-user social identity uniqueness migration present');
else fail('Stage 8 PostgreSQL cross-user social identity uniqueness migration present');
if (existsSync(join(root, 'boostora-api/tests/referrals-social-rules.test.ts'))) pass('Stage 8 referral and social normalization tests present');
else fail('Stage 8 referral and social normalization tests present');
if (existsSync(join(root, 'boostora-web/src/app/earner/referral/page.tsx')) && existsSync(join(root, 'boostora-web/src/app/advertiser/referral/page.tsx')) && existsSync(join(root, 'boostora-web/src/app/admin/referrals/page.tsx')) && existsSync(join(root, 'boostora-web/src/app/admin/social-accounts/page.tsx'))) pass('Stage 8 earner, advertiser, and admin referral/social screens present');
else fail('Stage 8 earner, advertiser, and admin referral/social screens present');


// Phase 2 — migration history and production deployment safety.
const migrationRoot = 'boostora-api/prisma/migrations';
const baselineMigration = `${migrationRoot}/0_init/migration.sql`;
const reconcileMigration = `${migrationRoot}/202612140008_reconcile_schema/migration.sql`;
existsSync(join(root, baselineMigration)) ? pass('Prisma baseline migration 0_init exists (Phase 2/5 deployment prerequisite)') : fail('Prisma baseline migration 0_init exists (Phase 2/5 deployment prerequisite)', 'Generate from prisma/baseline-schema.prisma using the documented Prisma migrate diff command; do not use a placeholder.');
const baselineGenerator = readFileSync(join(root, 'boostora-api/scripts/make-baseline.mjs'), 'utf8');
if (baselineGenerator.includes('--from-empty') && baselineGenerator.includes('baseline-schema.prisma') && baselineGenerator.includes('requiredTables')) pass('Baseline generator uses Prisma diff and validates core tables');
else fail('Baseline generator uses Prisma diff and validates core tables');
const staleStage43 = readFileSync(join(root, 'docs/archive/root/README_STAGE_43.md'), 'utf8');
if (!staleStage43.includes('There is still no `prisma/migrations` folder')) pass('Stage 43 documentation no longer contradicts migration history');
else fail('Stage 43 documentation no longer contradicts migration history');
const stage10Report = readFileSync(join(root, 'docs/archive/root/STAGE_10_FINAL_QA_REPORT.md'), 'utf8');
if (stage10Report.includes('initial `0_init/migration.sql` is absent')) pass('Stage 10 report accurately records missing baseline blocker');
else fail('Stage 10 report accurately records missing baseline blocker');
existsSync(join(root, reconcileMigration)) ? pass('Prisma guarded reconcile migration exists') : fail('Prisma guarded reconcile migration exists');
const archivedManualSql = walk(join(root, 'boostora-api/prisma/archive/manual-sql')).filter(p => p.endsWith('.sql'));
const activeManualSql = walk(join(root, 'boostora-api/prisma/manual')).filter(p => p.endsWith('.sql'));
if (archivedManualSql.length >= 3 && activeManualSql.length === 0) pass('Legacy manual SQL is archived outside the active migration path');
else fail('Legacy manual SQL is archived outside the active migration path', `${archivedManualSql.length} archived; ${activeManualSql.length} active`);
const render = readFileSync(join(root, 'render.yaml'), 'utf8');
const apiService = render.split('name: boostora-api')[1]?.split('  - type: worker')[0] ?? '';
const workerService = render.split('name: boostora-worker')[1]?.split('  - type: web')[0] ?? '';
if (apiService.includes('preDeployCommand: npx prisma migrate deploy')) pass('Render API service owns Prisma migrate deploy');
else fail('Render API service owns Prisma migrate deploy');
if (!workerService.includes('preDeployCommand')) pass('Render worker does not run Prisma migrations');
else fail('Render worker does not run Prisma migrations');
if (render.includes('key: ADMIN_2FA_REQUIRED\n        value: "true"')) pass('Render requires admin 2FA in production');
else fail('Render requires admin 2FA in production');
if (render.includes('key: TRUST_PROXY_HOPS\n        value: "1"')) pass('Render trusted proxy hop count is explicit');
else fail('Render trusted proxy hop count is explicit');
const envSource = readFileSync(join(root, 'boostora-api/src/config/env.ts'), 'utf8');
const serverSource = readFileSync(join(root, 'boostora-api/src/server.ts'), 'utf8');
const limiterSource = readFileSync(join(root, 'boostora-api/src/lib/rate-limit.ts'), 'utf8');
const prodChecks = readFileSync(join(root, 'boostora-api/src/lib/prod-checks.ts'), 'utf8');
const sessionsSource = readFileSync(join(root, 'boostora-api/src/services/sessions.ts'), 'utf8');
const adminSource = readFileSync(join(root, 'boostora-api/src/routes/admin.routes.ts'), 'utf8');
if (envSource.includes('TRUST_PROXY_HOPS') && envSource.includes('parseTrustProxyHops') && serverSource.includes('app.set("trust proxy", env.TRUST_PROXY_HOPS)')) pass('Express trusts only the configured bounded proxy hop count');
else fail('Express trusts only the configured bounded proxy hop count');
if (serverSource.includes('inMemoryGlobalRateLimit()') && !serverSource.includes('rateLimit({ name: "global"')) pass('Global API limiter is per-process and does not write a PostgreSQL bucket per request');
else fail('Global API limiter is per-process and does not write a PostgreSQL bucket per request');
if (limiterSource.includes('maxKeys = 50_000') && limiterSource.includes('sweepGlobalRateLimit') && serverSource.includes('setInterval(sweepGlobalRateLimit, 60_000)')) pass('In-memory global limiter has a hard key cap and periodic sweep');
else fail('In-memory global limiter has a hard key cap and periodic sweep');
if (prodChecks.includes('getRegistrableDomain') && prodChecks.includes('isManagedPlatformHost') && prodChecks.includes('same registrable domain')) pass('Production refuses cross-site and managed-platform origins using public suffix rules');
else fail('Production refuses cross-site and managed-platform origins using public suffix rules');
if (serverSource.includes('isAllowedFrontendOrigin(origin, env.FRONTEND_ORIGIN)') && sessionsSource.includes('isAllowedFrontendOrigin(origin, env.FRONTEND_ORIGIN)')) pass('CORS and cookie-authenticated writes allow only the exact frontend origin');
else fail('CORS and cookie-authenticated writes allow only the exact frontend origin');
if (sessionsSource.includes('sessionCookieName') && sessionsSource.includes('sessionCookieOptions')) pass('Session cookie policy is centralized for __Host-, HttpOnly, Secure, SameSite=Lax and host-only scope');
else fail('Session cookie policy is centralized for __Host-, HttpOnly, Secure, SameSite=Lax and host-only scope');
if (adminSource.includes('/diagnostics/client-ip') && adminSource.includes('forwardedFor') && adminSource.includes('trustedProxyHops')) pass('Admin-only client-IP diagnostics endpoint is present');
else fail('Admin-only client-IP diagnostics endpoint is present');
const financialSource = readFileSync(join(root, 'boostora-api/src/routes/financial.routes.ts'), 'utf8');
const apiKeySource = readFileSync(join(root, 'boostora-api/src/routes/api-keys.routes.ts'), 'utf8');
if (financialSource.includes('bankChangeLimiter') && financialSource.includes('withdrawalLimiter') && apiKeySource.includes('revokeLimiter')) pass('Sensitive bank and API-key changes retain database-backed route limits');
else fail('Sensitive bank and API-key changes retain database-backed route limits');
for (const file of ['DEPLOYMENT.md', 'boostora-api/tests/site-domain.test.ts', 'boostora-api/tests/cookie-rules.test.ts', 'boostora-api/tests/proxy-rules.test.ts', 'boostora-api/tests/rate-limit.test.ts']) {
  existsSync(join(root, file)) ? pass(`Phase 2 artifact exists: ${file}`) : fail(`Phase 2 artifact exists: ${file}`);
}
const apiEnvExample = readFileSync(join(root, 'boostora-api/.env.example'), 'utf8');
const webEnvExample = readFileSync(join(root, 'boostora-web/.env.example'), 'utf8');
if (apiEnvExample.includes('TRUST_PROXY_HOPS=')) pass('API env example documents TRUST_PROXY_HOPS');
else fail('API env example documents TRUST_PROXY_HOPS');
if (apiEnvExample.includes('FRONTEND_ORIGIN=') && apiEnvExample.includes('API_URL=') && apiEnvExample.includes('ADMIN_2FA_REQUIRED=')) pass('API env example documents production origin and admin security settings');
else fail('API env example documents production origin and admin security settings');
if (webEnvExample.includes('NEXT_PUBLIC_API_URL') && webEnvExample.includes('NEXT_PUBLIC_SITE_URL')) pass('Web env example documents the public API and site origins');
else fail('Web env example documents the public API and site origins');

// Phase 5 — verification tooling and deployment regression gates.
const integrationDir = 'boostora-api/tests/integration';
const integrationFiles = walk(join(root, integrationDir));
if (existsSync(join(root, `${integrationDir}/setup.ts`)) && existsSync(join(root, `${integrationDir}/README.md`)) && integrationFiles.some(p => p.endsWith('.integration.test.ts'))) pass('PostgreSQL integration test harness, reset setup and README exist');
else fail('PostgreSQL integration test harness, reset setup and README exist');
if (apiPkg.scripts?.['test:integration'] === 'node scripts/run-integration.mjs' && existsSync(join(root, 'boostora-api/scripts/run-integration.mjs')) && existsSync(join(root, 'boostora-api/vitest.integration.config.ts'))) pass('Dedicated migrate-then-integration test command is configured');
else fail('Dedicated migrate-then-integration test command is configured');
const integrationReadme = existsSync(join(root, `${integrationDir}/README.md`)) ? readFileSync(join(root, `${integrationDir}/README.md`), 'utf8') : '';
if (integrationReadme.includes('TEST_DATABASE_URL') && integrationReadme.includes('separate Neon') && integrationReadme.includes('truncates')) pass('Integration instructions require a separate Neon branch and explain database resets');
else fail('Integration instructions require a separate Neon branch and explain database resets');
const smokeSource = readFileSync(join(root, 'boostora-api/scripts/smoke.mjs'), 'utf8');
if (smokeSource.includes('/api/admin/diagnostics/client-ip') && smokeSource.includes('/api/financial/admin/manual-deposits')) pass('Non-destructive smoke test checks client-IP diagnostics and pending manual deposits');
else fail('Non-destructive smoke test checks client-IP diagnostics and pending manual deposits');
const ciWorkflow = '.github/workflows/ci.yml';
if (existsSync(join(root, ciWorkflow))) {
  const ci = readFileSync(join(root, ciWorkflow), 'utf8');
  const requiredCi = ['node-version: 20', 'npm ci', 'prisma validate', 'prisma generate', 'npm run typecheck', 'npm test', 'npm run build', 'npm audit --audit-level=high'];
  const missingCi = requiredCi.filter(token => !ci.includes(token));
  if (!missingCi.length && ci.includes('continue-on-error: true')) pass('GitHub Actions CI covers both packages on Node 20 with non-blocking initial audits');
  else fail('GitHub Actions CI covers both packages on Node 20 with non-blocking initial audits', `Missing: ${missingCi.join(', ') || 'continue-on-error audit step'}`);
} else fail('GitHub Actions CI workflow exists');
if (/key:\s*ADMIN_2FA_REQUIRED\s*\n\s*value:\s*"false"/.test(render)) fail('Phase 5 QA gate: Render does not disable mandatory admin 2FA');
else pass('Phase 5 QA gate: Render does not disable mandatory admin 2FA');
const envAndDeploymentFiles = [
  'render.yaml', 'boostora-api/.env.example', 'boostora-web/.env.example', 'DEPLOYMENT.md',
  'SETUP_ON_LAPTOP.md', 'README.md',
].filter(file => existsSync(join(root, file)));
const managedDomainExamples = envAndDeploymentFiles.flatMap(file => {
  const content = readFileSync(join(root, file), 'utf8');
  return content.split(/\r?\n/).map((line, index) => ({ file, line: index + 1, text: line }))
    .filter(item => /(?:FRONTEND_ORIGIN|API_URL)\s*(?:=|:)\s*[\"'`]?https?:\/\/[^\s\"'`]*onrender\.com/i.test(item.text));
});
if (!managedDomainExamples.length) pass('Phase 5 QA gate: no onrender.com FRONTEND_ORIGIN/API_URL examples');
else fail('Phase 5 QA gate: no onrender.com FRONTEND_ORIGIN/API_URL examples', managedDomainExamples.map(item => `${item.file}:${item.line}`).join(', '));
const payoutOutcomeCallSites = apiSource.flatMap(file => {
  const source = readFileSync(file, 'utf8');
  return [...source.matchAll(/\bpayoutSubmissionOutcome\s*\(/g)].map(match => ({ file, index: match.index ?? 0, source }));
}).filter(item => !item.file.endsWith('/lib/payout-rules.ts'));
const payoutOutcomeSafe = payoutOutcomeCallSites.length === 1
  && payoutOutcomeCallSites[0].file.endsWith('/services/korapay-payouts.ts')
  && payoutOutcomeCallSites[0].index > payoutOutcomeCallSites[0].source.indexOf('submitted = await provider.createPayout');
if (payoutOutcomeSafe) pass('Phase 5 QA gate: payoutSubmissionOutcome is used only in createPayout error handling');
else fail('Phase 5 QA gate: payoutSubmissionOutcome is used only in createPayout error handling', `${payoutOutcomeCallSites.length} backend call site(s) found.`);

// Stage 6 — session cleanup, single production worker, truthful integrations and upload-purpose isolation.
const authMiddleware = readFileSync(join(root, 'boostora-api/src/middleware/auth.ts'), 'utf8');
const workerSource = readFileSync(join(root, 'boostora-api/src/worker.ts'), 'utf8');
const integrationRoute = readFileSync(join(root, 'boostora-api/src/routes/admin-system.routes.ts'), 'utf8');
const integrationRegistry = readFileSync(join(root, 'boostora-api/src/integrations/registry.ts'), 'utf8');
const depositWebhook = readFileSync(join(root, 'boostora-api/src/services/korapay-deposits.ts'), 'utf8');
const payoutWebhook = readFileSync(join(root, 'boostora-api/src/services/korapay-payouts.ts'), 'utf8');
const supportRoutes = readFileSync(join(root, 'boostora-api/src/routes/support.routes.ts'), 'utf8');
const schemaSource = readFileSync(join(root, 'boostora-api/prisma/schema.prisma'), 'utf8');
const packageSource = readJson('boostora-api/package.json');
if (!authMiddleware.includes('verifySession') && !authMiddleware.includes('startsWith("Bearer ")') && !existsSync(join(root, 'boostora-api/src/lib/jwt.ts')) && !packageSource.dependencies?.jsonwebtoken) pass('Stage 6: legacy browser JWT authentication and dependency removed');
else fail('Stage 6: legacy browser JWT authentication and dependency removed');
if (serverSource.includes('if (env.RUN_JOBS_IN_API)') && serverSource.includes('loadSettingsSafely()') && workerSource.includes('processEmailOutbox') && workerSource.includes('reconcileDueKorapayPayouts') && /key:\s*RUN_JOBS_IN_API\s*\n\s*value:\s*"false"/.test(render)) pass('Stage 6: worker owns production jobs; API job runner is opt-in and disabled on Render');
else fail('Stage 6: worker owns production jobs; API job runner is opt-in and disabled on Render');
if (integrationRoute.includes('integrationStatus()') && integrationRegistry.includes('buildIntegrationStatus') && !integrationRoute.includes('state: "off", note: "Not connected. Advertiser deposits')) pass('Stage 6: admin integrations panel reads actual provider configuration');
else fail('Stage 6: admin integrations panel reads actual provider configuration');
if (depositWebhook.includes('recordInvalidWebhookSignature(PROVIDER)') && payoutWebhook.includes('recordInvalidWebhookSignature(PROVIDER)') && !depositWebhook.includes('invalid_${payloadHash}') && !payoutWebhook.includes('invalid_payout_${payloadHash}')) pass('Stage 6: invalid Korapay signatures are counted in memory, not persisted per payload');
else fail('Stage 6: invalid Korapay signatures are counted in memory, not persisted per payload');
const purposeMigration = 'boostora-api/prisma/migrations/202612150003_stage6_cleanup/migration.sql';
if (schemaSource.includes('enum UploadPurpose { PROOF SUPPORT }') && schemaSource.includes('purpose    UploadPurpose?') && existsSync(join(root, purposeMigration)) && uploadRoutes.includes('purpose: "PROOF"') && supportRoutes.includes('purpose: "SUPPORT"') && taskRoutes.includes('uploadPurposeMatches(file.purpose, "PROOF")')) pass('Stage 6: proof and support uploads have separate enforced purposes and a migration');
else fail('Stage 6: proof and support uploads have separate enforced purposes and a migration');
for (const file of ['README.md', 'DEPLOYMENT.md', 'SETUP_ON_LAPTOP.md', 'SECURITY.md', 'CHANGELOG_AUDIT_FIXES.md']) {
  if (existsSync(join(root, file))) pass(`Stage 6 canonical documentation exists: ${file}`); else fail(`Stage 6 canonical documentation exists: ${file}`);
}
if (!existsSync(join(root, 'README_STAGE_43.md')) && existsSync(join(root, 'docs/archive/root/README_STAGE_43.md'))) pass('Stage 6 obsolete stage reports are archived');
else fail('Stage 6 obsolete stage reports are archived');
const stage6Tests = ['integration-status.test.ts', 'webhook-abuse.test.ts', 'upload-purpose.test.ts', 'stage6-cleanup.test.ts'];
const missingStage6Tests = stage6Tests.filter(name => !existsSync(join(root, 'boostora-api/tests', name)));
if (!missingStage6Tests.length) pass('Stage 6 unit tests cover integration status, webhook abuse, upload purpose and runtime cleanup');
else fail('Stage 6 unit tests cover integration status, webhook abuse, upload purpose and runtime cleanup', missingStage6Tests.join(', '));
if (!render.includes('key: JWT_SECRET') && !readFileSync(join(root, 'boostora-api/.env.example'), 'utf8').includes('JWT_SECRET') && !readFileSync(join(root, 'boostora-api/src/config/env.ts'), 'utf8').includes('JWT_SECRET') && !packageSource.dependencies?.jsonwebtoken) pass('Stage 6: obsolete JWT secret configuration removed');
else fail('Stage 6: obsolete JWT secret configuration removed');
const predeployScript = join(root, 'scripts/predeploy.sh');
if (existsSync(predeployScript) && readFileSync(predeployScript, 'utf8').includes('npm run db:baseline') && readFileSync(predeployScript, 'utf8').includes('npm run check') && readFileSync(predeployScript, 'utf8').includes('npm run test:integration')) pass('Deployment helper runs baseline generation, API/web checks and optional isolated integration tests');
else fail('Deployment helper runs baseline generation, API/web checks and optional isolated integration tests');
const payoutRulesSource = readFileSync(join(root, 'boostora-api/src/lib/payout-rules.ts'), 'utf8');
const payoutServiceSource = readFileSync(join(root, 'boostora-api/src/services/korapay-payouts.ts'), 'utf8');
if (payoutRulesSource.includes('checkHighValuePayoutApproval') && payoutServiceSource.includes('approvedById: item.approvedById') && payoutServiceSource.includes('payoutInitiatedById: item.payoutInitiatedById') && payoutServiceSource.includes('requireDifferentFromInitiator: true')) pass('Phase 3 closure: high-value payout initiation and stuck-payout release require independent administrators');
else fail('Phase 3 closure: high-value payout initiation and stuck-payout release require independent administrators');

const failures = checks.filter((c) => !c.ok);
console.log('BOOSTORA STATIC QA');
console.log(`Root: ${root}`);
for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? ` — ${c.detail}` : ''}`);
for (const w of warnings) console.log(`WARN  ${w.name} — ${w.detail}`);
console.log(`\n${checks.length - failures.length}/${checks.length} structural checks passed; ${warnings.length} warning(s); ${failures.length} failure(s).`);
process.exitCode = failures.length ? 1 : 0;
