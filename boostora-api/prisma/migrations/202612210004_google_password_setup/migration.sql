-- Mark only newly created Google OAuth accounts as needing an explicit Boostora password.
ALTER TABLE "User" ADD COLUMN "passwordSetupRequired" BOOLEAN NOT NULL DEFAULT false;
