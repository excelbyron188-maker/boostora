import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { SEED_FAQS, SEED_PRICING_RULES } from "../lib/seed-data";

// Adds starter pricing rules and FAQs to an EMPTY part of the database. Safe to run again:
// existing rules and FAQs (including ones an admin edited or unpublished) are never changed or duplicated.
//   npm run db:seed       (also runs automatically after `prisma migrate dev` on a new database)
const prisma = new PrismaClient();

async function main() {
  let rules = 0, faqs = 0;
  for (const r of SEED_PRICING_RULES) {
    const exists = await prisma.pricingRule.findUnique({ where: { platform_engagementType: { platform: r.platform, engagementType: r.engagementType } }, select: { id: true } });
    if (exists) continue;
    await prisma.pricingRule.create({ data: { ...r, isActive: true } });
    rules++;
  }
  for (const f of SEED_FAQS) {
    const exists = await prisma.faq.findFirst({ where: { question: f.question }, select: { id: true } });
    if (exists) continue;
    await prisma.faq.create({ data: { ...f, isPublished: true } });
    faqs++;
  }
  console.log(`Seed finished: ${rules} pricing rule(s) and ${faqs} FAQ(s) added. Nothing existing was changed.`);
}
main().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
