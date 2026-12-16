import "dotenv/config";
import { PrismaClient } from "@prisma/client";

// Recalculates Task.takenCount (spots held by PENDING + APPROVED submissions). Safe to run any time;
// needed once if tasks and submissions existed before Stage 13.   npm run tasks:recount
const prisma = new PrismaClient();
prisma.$executeRaw`UPDATE "Task" t SET "takenCount" = (SELECT COUNT(*) FROM "TaskSubmission" s WHERE s."taskId" = t.id AND s.status IN ('PENDING','APPROVED'))`
  .then(n => console.log(`Recounted ${n} tasks.`))
  .catch(e => { console.error(e.message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
