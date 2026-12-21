-- Google-created accounts use a random internal hash until the owner chooses a password.
ALTER TABLE "User" ADD COLUMN "passwordSetupRequired" BOOLEAN NOT NULL DEFAULT false;
