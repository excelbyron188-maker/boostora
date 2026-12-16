-- Stage 8: prevent one social identity from being claimed by multiple members
-- while it is awaiting review or verified. Rejected accounts release the identity.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "SocialAccount"
    WHERE "status" IN ('PENDING'::"SocialAccountStatus", 'VERIFIED'::"SocialAccountStatus")
    GROUP BY "platform", "username"
    HAVING COUNT(DISTINCT "userId") > 1
  ) THEN
    RAISE EXCEPTION 'Stage 8 migration blocked: duplicate pending/verified social accounts exist. Review SocialAccount rows grouped by platform and username before retrying.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "SocialAccount_platform_username_active_key"
ON "SocialAccount" ("platform", "username")
WHERE "status" IN ('PENDING'::"SocialAccountStatus", 'VERIFIED'::"SocialAccountStatus");
