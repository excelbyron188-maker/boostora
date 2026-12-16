import { SocialPlatform } from "@prisma/client";
import { prisma } from "../lib/prisma";

export async function hasVerifiedSocialAccount(userId: string, platform: SocialPlatform) {
  const count = await prisma.socialAccount.count({ where: { userId, platform, status: "VERIFIED" } });
  return count > 0;
}
