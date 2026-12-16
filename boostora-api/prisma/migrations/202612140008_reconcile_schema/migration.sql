-- Reconcile additive schema features that were previously documented as manual SQL.
-- Every operation is guarded so databases that already received a manual change remain safe.
-- This migration intentionally does not alter or delete existing user, wallet, payout or audit data.

-- Stage 32 notification deep-link pointers.
ALTER TABLE IF EXISTS "Notification" ADD COLUMN IF NOT EXISTS "entityType" TEXT;
ALTER TABLE IF EXISTS "Notification" ADD COLUMN IF NOT EXISTS "entityId" TEXT;

-- Stage 41 legal-terms acceptance and advertiser API keys.
ALTER TABLE IF EXISTS "User" ADD COLUMN IF NOT EXISTS "termsAcceptedAt" TIMESTAMP(3);
ALTER TABLE IF EXISTS "User" ADD COLUMN IF NOT EXISTS "termsVersion" TEXT;

CREATE TABLE IF NOT EXISTS "ApiKey" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "prefix" TEXT NOT NULL,
  "keyHash" TEXT NOT NULL,
  "lastUsedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "ApiKey" ADD COLUMN IF NOT EXISTS "userId" TEXT;
ALTER TABLE "ApiKey" ADD COLUMN IF NOT EXISTS "name" TEXT;
ALTER TABLE "ApiKey" ADD COLUMN IF NOT EXISTS "prefix" TEXT;
ALTER TABLE "ApiKey" ADD COLUMN IF NOT EXISTS "keyHash" TEXT;
ALTER TABLE "ApiKey" ADD COLUMN IF NOT EXISTS "lastUsedAt" TIMESTAMP(3);
ALTER TABLE "ApiKey" ADD COLUMN IF NOT EXISTS "revokedAt" TIMESTAMP(3);
ALTER TABLE "ApiKey" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE UNIQUE INDEX IF NOT EXISTS "ApiKey_keyHash_key" ON "ApiKey"("keyHash");
CREATE INDEX IF NOT EXISTS "ApiKey_userId_revokedAt_idx" ON "ApiKey"("userId", "revokedAt");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ApiKey_userId_fkey' AND conrelid = '"ApiKey"'::regclass) THEN
    ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Stage 3 Korapay pay-in records. The status enum is created by 202612140003_korapay_payins.
CREATE TABLE IF NOT EXISTS "DepositIntent" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "idempotencyKey" TEXT,
  "provider" TEXT NOT NULL DEFAULT 'korapay',
  "providerReference" TEXT,
  "expectedAmountKobo" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'NGN',
  "status" "DepositIntentStatus" NOT NULL DEFAULT 'INITIALIZING',
  "checkoutUrl" TEXT,
  "failureReason" TEXT,
  "verifiedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DepositIntent_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "DepositIntent" ADD COLUMN IF NOT EXISTS "userId" TEXT;
ALTER TABLE "DepositIntent" ADD COLUMN IF NOT EXISTS "reference" TEXT;
ALTER TABLE "DepositIntent" ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;
ALTER TABLE "DepositIntent" ADD COLUMN IF NOT EXISTS "provider" TEXT NOT NULL DEFAULT 'korapay';
ALTER TABLE "DepositIntent" ADD COLUMN IF NOT EXISTS "providerReference" TEXT;
ALTER TABLE "DepositIntent" ADD COLUMN IF NOT EXISTS "expectedAmountKobo" INTEGER;
ALTER TABLE "DepositIntent" ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'NGN';
ALTER TABLE "DepositIntent" ADD COLUMN IF NOT EXISTS "status" "DepositIntentStatus" NOT NULL DEFAULT 'INITIALIZING';
ALTER TABLE "DepositIntent" ADD COLUMN IF NOT EXISTS "checkoutUrl" TEXT;
ALTER TABLE "DepositIntent" ADD COLUMN IF NOT EXISTS "failureReason" TEXT;
ALTER TABLE "DepositIntent" ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMP(3);
ALTER TABLE "DepositIntent" ADD COLUMN IF NOT EXISTS "completedAt" TIMESTAMP(3);
ALTER TABLE "DepositIntent" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
ALTER TABLE "DepositIntent" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DepositIntent" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "DepositIntent" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "DepositIntent" ALTER COLUMN "updatedAt" SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "DepositIntent_idempotencyKey_key" ON "DepositIntent"("idempotencyKey");
CREATE UNIQUE INDEX IF NOT EXISTS "DepositIntent_reference_key" ON "DepositIntent"("reference");
CREATE UNIQUE INDEX IF NOT EXISTS "DepositIntent_providerReference_key" ON "DepositIntent"("providerReference");
CREATE INDEX IF NOT EXISTS "DepositIntent_userId_createdAt_idx" ON "DepositIntent"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "DepositIntent_status_expiresAt_idx" ON "DepositIntent"("status", "expiresAt");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DepositIntent_userId_fkey' AND conrelid = '"DepositIntent"'::regclass) THEN
    ALTER TABLE "DepositIntent" ADD CONSTRAINT "DepositIntent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "ProviderEvent" (
  "id" TEXT NOT NULL,
  "provider" TEXT NOT NULL,
  "providerEventId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "reference" TEXT,
  "signatureValid" BOOLEAN NOT NULL,
  "payloadHash" TEXT NOT NULL,
  "processingStatus" TEXT NOT NULL DEFAULT 'RECEIVED',
  "processingError" TEXT,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3),
  CONSTRAINT "ProviderEvent_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "ProviderEvent" ADD COLUMN IF NOT EXISTS "provider" TEXT;
ALTER TABLE "ProviderEvent" ADD COLUMN IF NOT EXISTS "providerEventId" TEXT;
ALTER TABLE "ProviderEvent" ADD COLUMN IF NOT EXISTS "eventType" TEXT;
ALTER TABLE "ProviderEvent" ADD COLUMN IF NOT EXISTS "reference" TEXT;
ALTER TABLE "ProviderEvent" ADD COLUMN IF NOT EXISTS "signatureValid" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ProviderEvent" ALTER COLUMN "signatureValid" DROP DEFAULT;
ALTER TABLE "ProviderEvent" ADD COLUMN IF NOT EXISTS "payloadHash" TEXT;
ALTER TABLE "ProviderEvent" ADD COLUMN IF NOT EXISTS "processingStatus" TEXT NOT NULL DEFAULT 'RECEIVED';
ALTER TABLE "ProviderEvent" ADD COLUMN IF NOT EXISTS "processingError" TEXT;
ALTER TABLE "ProviderEvent" ADD COLUMN IF NOT EXISTS "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "ProviderEvent" ADD COLUMN IF NOT EXISTS "processedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX IF NOT EXISTS "ProviderEvent_provider_providerEventId_key" ON "ProviderEvent"("provider", "providerEventId");
CREATE INDEX IF NOT EXISTS "ProviderEvent_provider_reference_idx" ON "ProviderEvent"("provider", "reference");
CREATE INDEX IF NOT EXISTS "ProviderEvent_processingStatus_receivedAt_idx" ON "ProviderEvent"("processingStatus", "receivedAt");

-- Stage 4 payout metadata (the Phase 1 payout-not-found counter is added by its own later migration).
ALTER TABLE IF EXISTS "Withdrawal" ADD COLUMN IF NOT EXISTS "payoutProvider" TEXT;
ALTER TABLE IF EXISTS "Withdrawal" ADD COLUMN IF NOT EXISTS "providerReference" TEXT;
ALTER TABLE IF EXISTS "Withdrawal" ADD COLUMN IF NOT EXISTS "payoutState" TEXT NOT NULL DEFAULT 'NOT_SUBMITTED';
ALTER TABLE IF EXISTS "Withdrawal" ADD COLUMN IF NOT EXISTS "payoutSubmittedAt" TIMESTAMP(3);
ALTER TABLE IF EXISTS "Withdrawal" ADD COLUMN IF NOT EXISTS "payoutVerifiedAt" TIMESTAMP(3);
ALTER TABLE IF EXISTS "Withdrawal" ADD COLUMN IF NOT EXISTS "payoutLastCheckedAt" TIMESTAMP(3);
ALTER TABLE IF EXISTS "Withdrawal" ADD COLUMN IF NOT EXISTS "payoutFailureReason" TEXT;
ALTER TABLE IF EXISTS "Withdrawal" ADD COLUMN IF NOT EXISTS "payoutAttemptCount" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE IF EXISTS "Withdrawal" ADD COLUMN IF NOT EXISTS "payoutProviderFeeKobo" INTEGER;
CREATE UNIQUE INDEX IF NOT EXISTS "Withdrawal_providerReference_key" ON "Withdrawal"("providerReference");
CREATE INDEX IF NOT EXISTS "Withdrawal_payoutState_updatedAt_idx" ON "Withdrawal"("payoutState", "updatedAt");

-- Stage 5 durable email delivery and notification preferences.
CREATE TABLE IF NOT EXISTS "EmailOutbox" (
  "id" TEXT NOT NULL,
  "recipient" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "textBody" TEXT NOT NULL,
  "htmlBody" TEXT,
  "category" TEXT NOT NULL DEFAULT 'SYSTEM',
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 5,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lockedAt" TIMESTAMP(3),
  "providerMessageId" TEXT,
  "acceptedAt" TIMESTAMP(3),
  "lastError" TEXT,
  "deliveredAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EmailOutbox_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "EmailOutbox" ADD COLUMN IF NOT EXISTS "recipient" TEXT;
ALTER TABLE "EmailOutbox" ADD COLUMN IF NOT EXISTS "subject" TEXT;
ALTER TABLE "EmailOutbox" ADD COLUMN IF NOT EXISTS "textBody" TEXT;
ALTER TABLE "EmailOutbox" ADD COLUMN IF NOT EXISTS "htmlBody" TEXT;
ALTER TABLE "EmailOutbox" ADD COLUMN IF NOT EXISTS "category" TEXT NOT NULL DEFAULT 'SYSTEM';
ALTER TABLE "EmailOutbox" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE "EmailOutbox" ADD COLUMN IF NOT EXISTS "attempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "EmailOutbox" ADD COLUMN IF NOT EXISTS "maxAttempts" INTEGER NOT NULL DEFAULT 5;
ALTER TABLE "EmailOutbox" ADD COLUMN IF NOT EXISTS "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "EmailOutbox" ADD COLUMN IF NOT EXISTS "lockedAt" TIMESTAMP(3);
ALTER TABLE "EmailOutbox" ADD COLUMN IF NOT EXISTS "providerMessageId" TEXT;
ALTER TABLE "EmailOutbox" ADD COLUMN IF NOT EXISTS "acceptedAt" TIMESTAMP(3);
ALTER TABLE "EmailOutbox" ADD COLUMN IF NOT EXISTS "lastError" TEXT;
ALTER TABLE "EmailOutbox" ADD COLUMN IF NOT EXISTS "deliveredAt" TIMESTAMP(3);
ALTER TABLE "EmailOutbox" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
ALTER TABLE "EmailOutbox" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "EmailOutbox" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "EmailOutbox" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "EmailOutbox" ALTER COLUMN "updatedAt" SET NOT NULL;
CREATE INDEX IF NOT EXISTS "EmailOutbox_status_nextAttemptAt_idx" ON "EmailOutbox"("status", "nextAttemptAt");
CREATE INDEX IF NOT EXISTS "EmailOutbox_recipient_createdAt_idx" ON "EmailOutbox"("recipient", "createdAt");

CREATE TABLE IF NOT EXISTS "EmailProviderEvent" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "emailId" TEXT,
  "payload" JSONB,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3),
  CONSTRAINT "EmailProviderEvent_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "EmailProviderEvent" ADD COLUMN IF NOT EXISTS "eventId" TEXT;
ALTER TABLE "EmailProviderEvent" ADD COLUMN IF NOT EXISTS "eventType" TEXT;
ALTER TABLE "EmailProviderEvent" ADD COLUMN IF NOT EXISTS "emailId" TEXT;
ALTER TABLE "EmailProviderEvent" ADD COLUMN IF NOT EXISTS "payload" JSONB;
ALTER TABLE "EmailProviderEvent" ADD COLUMN IF NOT EXISTS "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "EmailProviderEvent" ADD COLUMN IF NOT EXISTS "processedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX IF NOT EXISTS "EmailProviderEvent_eventId_key" ON "EmailProviderEvent"("eventId");
CREATE INDEX IF NOT EXISTS "EmailProviderEvent_emailId_receivedAt_idx" ON "EmailProviderEvent"("emailId", "receivedAt");

CREATE TABLE IF NOT EXISTS "NotificationPreference" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "inAppEnabled" BOOLEAN NOT NULL DEFAULT true,
  "emailEnabled" BOOLEAN NOT NULL DEFAULT true,
  "securityEmail" BOOLEAN NOT NULL DEFAULT true,
  "walletEmail" BOOLEAN NOT NULL DEFAULT true,
  "campaignEmail" BOOLEAN NOT NULL DEFAULT true,
  "supportEmail" BOOLEAN NOT NULL DEFAULT true,
  "taskEmail" BOOLEAN NOT NULL DEFAULT true,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "NotificationPreference" ADD COLUMN IF NOT EXISTS "userId" TEXT;
ALTER TABLE "NotificationPreference" ADD COLUMN IF NOT EXISTS "inAppEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "NotificationPreference" ADD COLUMN IF NOT EXISTS "emailEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "NotificationPreference" ADD COLUMN IF NOT EXISTS "securityEmail" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "NotificationPreference" ADD COLUMN IF NOT EXISTS "walletEmail" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "NotificationPreference" ADD COLUMN IF NOT EXISTS "campaignEmail" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "NotificationPreference" ADD COLUMN IF NOT EXISTS "supportEmail" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "NotificationPreference" ADD COLUMN IF NOT EXISTS "taskEmail" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "NotificationPreference" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "NotificationPreference" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "NotificationPreference" ALTER COLUMN "updatedAt" SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "NotificationPreference_userId_key" ON "NotificationPreference"("userId");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'NotificationPreference_userId_fkey' AND conrelid = '"NotificationPreference"'::regclass) THEN
    ALTER TABLE "NotificationPreference" ADD CONSTRAINT "NotificationPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- Stage 2 security/session/rate-limit tables. The normal Stage 2 migration creates these on a blank database.
CREATE TABLE IF NOT EXISTS "AdminTwoFactor" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "secretEncrypted" TEXT NOT NULL,
  "enabledAt" TIMESTAMP(3),
  "backupCodeHashes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "lastUsedStep" BIGINT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AdminTwoFactor_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "AdminTwoFactor" ADD COLUMN IF NOT EXISTS "userId" TEXT;
ALTER TABLE "AdminTwoFactor" ADD COLUMN IF NOT EXISTS "secretEncrypted" TEXT;
ALTER TABLE "AdminTwoFactor" ADD COLUMN IF NOT EXISTS "enabledAt" TIMESTAMP(3);
ALTER TABLE "AdminTwoFactor" ADD COLUMN IF NOT EXISTS "backupCodeHashes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "AdminTwoFactor" ADD COLUMN IF NOT EXISTS "lastUsedStep" BIGINT;
ALTER TABLE "AdminTwoFactor" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "AdminTwoFactor" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "AdminTwoFactor" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "AdminTwoFactor" ALTER COLUMN "updatedAt" SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "AdminTwoFactor_userId_key" ON "AdminTwoFactor"("userId");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AdminTwoFactor_userId_fkey' AND conrelid = '"AdminTwoFactor"'::regclass) THEN
    ALTER TABLE "AdminTwoFactor" ADD CONSTRAINT "AdminTwoFactor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "AuthSession" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "lastSeenAt" TIMESTAMP(3),
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuthSession_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "AuthSession" ADD COLUMN IF NOT EXISTS "userId" TEXT;
ALTER TABLE "AuthSession" ADD COLUMN IF NOT EXISTS "tokenHash" TEXT;
ALTER TABLE "AuthSession" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
ALTER TABLE "AuthSession" ADD COLUMN IF NOT EXISTS "revokedAt" TIMESTAMP(3);
ALTER TABLE "AuthSession" ADD COLUMN IF NOT EXISTS "lastSeenAt" TIMESTAMP(3);
ALTER TABLE "AuthSession" ADD COLUMN IF NOT EXISTS "ipAddress" TEXT;
ALTER TABLE "AuthSession" ADD COLUMN IF NOT EXISTS "userAgent" TEXT;
ALTER TABLE "AuthSession" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE UNIQUE INDEX IF NOT EXISTS "AuthSession_tokenHash_key" ON "AuthSession"("tokenHash");
CREATE INDEX IF NOT EXISTS "AuthSession_userId_revokedAt_expiresAt_idx" ON "AuthSession"("userId", "revokedAt", "expiresAt");
CREATE INDEX IF NOT EXISTS "AuthSession_expiresAt_idx" ON "AuthSession"("expiresAt");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AuthSession_userId_fkey' AND conrelid = '"AuthSession"'::regclass) THEN
    ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "RateLimitBucket" (
  "key" TEXT NOT NULL,
  "count" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("key")
);
ALTER TABLE "RateLimitBucket" ADD COLUMN IF NOT EXISTS "count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "RateLimitBucket" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "RateLimitBucket" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "RateLimitBucket" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "RateLimitBucket" ALTER COLUMN "updatedAt" SET NOT NULL;
CREATE INDEX IF NOT EXISTS "RateLimitBucket_expiresAt_idx" ON "RateLimitBucket"("expiresAt");

CREATE TABLE IF NOT EXISTS "LoginFailureBucket" (
  "key" TEXT NOT NULL,
  "count" INTEGER NOT NULL DEFAULT 0,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LoginFailureBucket_pkey" PRIMARY KEY ("key")
);
ALTER TABLE "LoginFailureBucket" ADD COLUMN IF NOT EXISTS "count" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "LoginFailureBucket" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "LoginFailureBucket" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "LoginFailureBucket" ALTER COLUMN "updatedAt" DROP DEFAULT;
ALTER TABLE "LoginFailureBucket" ALTER COLUMN "updatedAt" SET NOT NULL;
CREATE INDEX IF NOT EXISTS "LoginFailureBucket_expiresAt_idx" ON "LoginFailureBucket"("expiresAt");

-- Stage 42 private storage metadata on uploaded proof files.
ALTER TABLE IF EXISTS "UploadedFile" ADD COLUMN IF NOT EXISTS "storage" TEXT NOT NULL DEFAULT 'local';
ALTER TABLE IF EXISTS "UploadedFile" ADD COLUMN IF NOT EXISTS "storageRef" TEXT;
ALTER TABLE IF EXISTS "UploadedFile" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
ALTER TABLE IF EXISTS "UploadedFile" ADD COLUMN IF NOT EXISTS "deletingAt" TIMESTAMP(3);
ALTER TABLE IF EXISTS "UploadedFile" ADD COLUMN IF NOT EXISTS "supportTicketId" TEXT;
CREATE INDEX IF NOT EXISTS "UploadedFile_deletedAt_idx" ON "UploadedFile"("deletedAt");
CREATE INDEX IF NOT EXISTS "UploadedFile_deletingAt_idx" ON "UploadedFile"("deletingAt");
CREATE INDEX IF NOT EXISTS "UploadedFile_supportTicketId_idx" ON "UploadedFile"("supportTicketId");
DO $$ BEGIN
  IF to_regclass('"UploadedFile"') IS NOT NULL AND to_regclass('"SupportTicket"') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'UploadedFile_supportTicketId_fkey' AND conrelid = '"UploadedFile"'::regclass) THEN
    ALTER TABLE "UploadedFile" ADD CONSTRAINT "UploadedFile_supportTicketId_fkey" FOREIGN KEY ("supportTicketId") REFERENCES "SupportTicket"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
