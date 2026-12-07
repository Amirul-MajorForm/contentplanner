/**
 * Makes sure every client below exists (no ideas).
 * Safe to run on every deploy: it only adds names that are missing (archived ones count as present),
 * so adding a client is a one-line change here.
 */
import { PrismaClient } from "@prisma/client";
import { setupLink } from "../src/lib/secrets";

const db = new PrismaClient();

const CLIENTS = [
  { name: "Oatside SG", accent: "blue" as const },
  { name: "Yoga Movement", accent: "green" as const },
  { name: "MajorForm", accent: "plum" as const },
  { name: "Little Farms", accent: "blue" as const },
];

async function main() {
  const existing = new Set((await db.client.findMany({ select: { name: true } })).map((c) => c.name.toLowerCase()));
  const missing = CLIENTS.filter((c) => !existing.has(c.name.toLowerCase()));
  for (const c of missing) await db.client.create({ data: c });
  console.log(missing.length ? `Added clients: ${missing.map((c) => c.name).join(", ")}` : "Seed: all clients present.");

  const admins = await db.user.count({ where: { role: "admin", passwordHash: { not: null } } });
  if (!admins) {
    console.log("\n==========================================================");
    console.log("First-time setup: open this link to create the admin account");
    console.log(setupLink());
    console.log("==========================================================\n");
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
