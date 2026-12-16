import { afterAll, beforeEach } from "vitest";

const testUrl = process.env.TEST_DATABASE_URL?.trim();
if (!testUrl) throw new Error("TEST_DATABASE_URL is required for integration tests.");
if (process.env.BOOSTORA_ALLOW_TEST_DB_RESET !== "YES") throw new Error("BOOSTORA_ALLOW_TEST_DB_RESET=YES is required before integration tests may clear tables.");
if (process.env.DATABASE_URL && process.env.DATABASE_URL === testUrl) throw new Error("Refusing to use DATABASE_URL as TEST_DATABASE_URL.");

// Set the API's Prisma datasource before any application module is imported by a test.
process.env.NODE_ENV = "test";
process.env.DATABASE_URL = testUrl;
process.env.BANK_ENCRYPTION_KEY ||= "0123456789abcdef".repeat(4);

async function getPrisma() {
  const { prisma } = await import("../../src/lib/prisma");
  return prisma;
}

beforeEach(async () => {
  const db = await getPrisma();
  // The dedicated test database is emptied before each test. Keep Prisma's migration
  // bookkeeping so migrate deploy remains idempotent on the next run.
  await db.$executeRawUnsafe(`
    DO $$
    DECLARE table_list text;
    BEGIN
      SELECT string_agg(format('%I.%I', schemaname, tablename), ', ')
        INTO table_list
        FROM pg_tables
       WHERE schemaname = 'public'
         AND tablename <> '_prisma_migrations';
      IF table_list IS NOT NULL THEN
        EXECUTE 'TRUNCATE TABLE ' || table_list || ' CASCADE';
      END IF;
    END $$;
  `);
});

afterAll(async () => {
  const db = await getPrisma();
  await db.$disconnect();
});
