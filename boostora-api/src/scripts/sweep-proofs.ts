/** Run the screenshot cleanup once, now:   npm run storage:sweep   (the server also does this every 30 minutes). */
import { sweepProofFiles } from "../services/proof-cleanup";
import { prisma } from "../lib/prisma";

sweepProofFiles()
  .then(r => console.log("Screenshot cleanup finished:", r))
  .catch(e => { console.error("Screenshot cleanup failed:", (e as Error).message); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
