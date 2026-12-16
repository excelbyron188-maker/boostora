import "dotenv/config";
import bcrypt from "bcryptjs";
import readline from "readline/promises";
import { PrismaClient } from "@prisma/client";
import { generateReferralCode } from "../lib/pure";

// Local setup helpers. Email delivery is not connected yet, so nobody can verify an email by link.
//   npm run admin:create -- you@example.com yourusername     (asks for a password)
//   npm run user:activate -- someone@example.com             (development only)
const prisma = new PrismaClient();

async function main() {
  const [command, a, b] = process.argv.slice(2);
  if (command === "create-admin") {
    const email = a?.toLowerCase(), username = b;
    if (!email || !username) throw new Error("Usage: npm run admin:create -- <email> <username>");
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const password = await rl.question("Choose an admin password (min 12 characters): ");
    rl.close();
    if (password.length < 12) throw new Error("Password must be at least 12 characters.");
    const user = await prisma.user.create({ data: {
      firstName: "Admin", lastName: "User", username, email, passwordHash: await bcrypt.hash(password, 12),
      accountType: "ADMIN", status: "ACTIVE", emailVerifiedAt: new Date(), referralCode: generateReferralCode(username),
    }});
    console.log(`Admin created: ${user.email}`);
  } else if (command === "activate-user") {
    if (process.env.NODE_ENV === "production") throw new Error("Refusing to run in production.");
    if (!a) throw new Error("Usage: npm run user:activate -- <email>");
    const user = await prisma.user.update({ where: { email: a.toLowerCase() }, data: { status: "ACTIVE", emailVerifiedAt: new Date() } });
    console.log(`Activated: ${user.email}`);
  } else {
    throw new Error("Unknown command. Use create-admin or activate-user.");
  }
}
main().catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => prisma.$disconnect());
