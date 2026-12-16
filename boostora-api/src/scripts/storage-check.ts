/**
 * Try the configured screenshot storage end to end with a tiny test image: save it, read it back, delete it, confirm it is gone.
 * Run after setting STORAGE_PROVIDER and the CLOUDINARY_* values:   npm run storage:check
 * It never touches real screenshots or the database.
 */
import { randomBytes } from "crypto";
import { getStorageProvider } from "../integrations/registry";
import { prisma } from "../lib/prisma";

const PNG_1X1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function main() {
  const storage = getStorageProvider();
  const key = `${randomBytes(16).toString("hex")}.png`;
  console.log(`Storage provider: ${storage.name}`);
  const { ref } = await storage.put({ key, bytes: PNG_1X1, mimeType: "image/png" });
  console.log(`1/4 saved   OK${ref ? ` (${ref})` : ""}`);
  const back = await storage.read({ key, ref, mimeType: "image/png" });
  if (!back || back.length === 0) throw new Error("The file was saved but could not be read back.");
  console.log(`2/4 read    OK (${back.length} bytes)`);
  await storage.remove({ key, ref });
  console.log("3/4 deleted OK");
  const gone = await storage.read({ key, ref, mimeType: "image/png" });
  if (gone) throw new Error("The file is still readable after it was deleted.");
  console.log("4/4 gone    OK\n\nStorage works: save, read and delete all succeeded.");
}
main().catch(e => { console.error("\nStorage check FAILED:", (e as Error).message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
