/**
 * Seeds the starting client list (no ideas).
 * Safe to run on every deploy: it does nothing if any client already exists.
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const CLIENTS = [
  { name: "Oatside SG", accent: "blue" as const },
  { name: "Yoga Movement", accent: "green" as const },
  { name: "MajorForm", accent: "plum" as const },
];

async function main() {
  const existing = await db.client.count();
  if (existing > 0) {
    console.log(`Seed skipped: ${existing} client(s) already exist.`);
    return;
  }
  for (const c of CLIENTS) await db.client.create({ data: c });
  console.log(`Seeded ${CLIENTS.length} clients.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
