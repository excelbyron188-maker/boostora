-- Mark Google-linked accounts for first-time setup. A successful Google OAuth session proves mailbox ownership.
ALTER TABLE "User" ADD COLUMN "passwordSetupRequired" BOOLEAN NOT NULL DEFAULT false;
UPDATE "User" SET "passwordSetupRequired" = true WHERE "googleId" IS NOT NULL;
