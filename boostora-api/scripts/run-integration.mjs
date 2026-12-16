#!/usr/bin/env node
/**
 * Safe runner for destructive PostgreSQL integration tests.
 * Requires a dedicated TEST_DATABASE_URL and an explicit reset acknowledgement.
 */
import { execFileSync } from "node:child_process";
import { URL, fileURLToPath } from "node:url";

const testUrl = process.env.TEST_DATABASE_URL?.trim();
if (!testUrl) {
  console.error("TEST_DATABASE_URL is required. Use a separate Neon test branch; never use production.");
  process.exit(1);
}
if (process.env.BOOSTORA_ALLOW_TEST_DB_RESET !== "YES") {
  console.error("Set BOOSTORA_ALLOW_TEST_DB_RESET=YES to confirm that this dedicated test database may be migrated and cleared.");
  process.exit(1);
}
let parsed;
try { parsed = new URL(testUrl); } catch {
  console.error("TEST_DATABASE_URL must be a valid PostgreSQL URL.");
  process.exit(1);
}
if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
  console.error("TEST_DATABASE_URL must use the PostgreSQL protocol.");
  process.exit(1);
}
if (process.env.DATABASE_URL && process.env.DATABASE_URL === testUrl) {
  console.error("Refusing to reset TEST_DATABASE_URL because it is identical to DATABASE_URL.");
  process.exit(1);
}
if (/prod(uction)?/i.test(`${parsed.hostname}/${parsed.pathname}`)) {
  console.error("Refusing to run integration tests against a URL that appears to identify production.");
  process.exit(1);
}

const cwd = fileURLToPath(new URL("./", import.meta.url));
const env = {
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: testUrl,
  BANK_ENCRYPTION_KEY: process.env.BANK_ENCRYPTION_KEY || "0123456789abcdef".repeat(4),
};
const npm = process.platform === "win32" ? "npx.cmd" : "npx";

console.log("Applying committed Prisma migrations to TEST_DATABASE_URL...");
execFileSync(npm, ["prisma", "migrate", "deploy", "--schema", "prisma/schema.prisma"], { cwd, env, stdio: "inherit", ...(process.platform === "win32" ? { shell: true } : {}) });
console.log("Running isolated PostgreSQL integration tests...");
execFileSync(npm, ["vitest", "run", "--config", "vitest.integration.config.ts"], { cwd, env, stdio: "inherit", ...(process.platform === "win32" ? { shell: true } : {}) });
