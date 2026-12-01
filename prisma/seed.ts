/**
 * Seeds sample clients, team members and ideas.
 * Safe to run on every deploy: it does nothing if any client already exists.
 * Force a reseed locally with: SEED_FORCE=1 npm run db:seed (wipes ideas and clients).
 */
import { PrismaClient, type Format, type Platform, type Stage } from "@prisma/client";

const db = new PrismaClient();

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY);
const ahead = (days: number) => new Date(Date.now() + days * DAY);
/** Today 23:59 in Singapore (UTC+8). */
function todaySgtEnd() {
  const sgt = new Date(Date.now() + 8 * 3600 * 1000);
  sgt.setUTCHours(23, 59, 0, 0);
  return new Date(sgt.getTime() - 8 * 3600 * 1000);
}

async function main() {
  const existing = await db.client.count();
  if (existing > 0 && !process.env.SEED_FORCE) {
    console.log(`Seed skipped: ${existing} client(s) already exist.`);
    return;
  }
  if (process.env.SEED_FORCE) {
    await db.client.deleteMany();
  }

  const people = ["Aisyah", "Daniel", "Nadia", "Wei Ling"];
  const users = await Promise.all(
    people.map((name) =>
      db.user.upsert({
        where: { email: `sample+${name.toLowerCase().replace(/\s/g, "")}@majorform.co` },
        update: {},
        create: { name, email: `sample+${name.toLowerCase().replace(/\s/g, "")}@majorform.co` },
      }),
    ),
  );
  const [aisyah, daniel, nadia, weiling] = users;

  const oatside = await db.client.create({ data: { name: "Oatside SG", accent: "blue" } });
  const yoga = await db.client.create({ data: { name: "Yoga Movement", accent: "green" } });
  const majorform = await db.client.create({ data: { name: "MajorForm", accent: "plum" } });

  type Seed = {
    title: string;
    format: Format;
    platforms: Platform[];
    stage: Stage;
    owner: (typeof users)[number];
    age: number;
    hook?: string;
    keyMessage?: string;
    cta?: string;
    notes?: string;
    voteClosesAt?: Date;
    shootDate?: Date;
    shootLocation?: string;
    postDate?: Date;
    refs?: { url: string; label?: string }[];
    votes?: [number, "keep" | "pass"][];
    comments?: [number, string][];
  };

  const oatsideIdeas: Seed[] = [
    {
      title: "Barista vs home: blind taste test",
      format: "reel", platforms: ["ig", "tiktok"], stage: "shortlist", owner: aisyah, age: 2,
      hook: "Two cups. One made by a barista, one at home. Can you tell?",
      keyMessage: "Oatside foams like café milk, even with a home steam wand.",
      cta: "Link in bio to find a stockist",
      voteClosesAt: todaySgtEnd(),
      votes: [[1, "keep"], [2, "keep"], [3, "keep"], [0, "pass"]],
      comments: [[1, "Love this. Can we get a real barista from Common Man?"]],
    },
    {
      title: "“Things I'd never buy again” with an oat milk twist",
      format: "tiktok", platforms: ["tiktok"], stage: "idea", owner: daniel, age: 1,
      notes: "Trend audio, sound linked in the reference.",
      refs: [{ url: "https://www.tiktok.com/tag/thingsidneverbuyagain", label: "TikTok trend" }],
      votes: [[0, "keep"], [2, "keep"], [3, "keep"]],
      comments: [[0, "Works if we keep it under 20s."], [2, "Could end on the carton reveal."]],
    },
    {
      title: "5 coffee orders, ranked by how much oat milk they need",
      format: "carousel", platforms: ["ig"], stage: "idea", owner: nadia, age: 4,
      votes: [[0, "keep"], [1, "keep"]],
    },
    {
      title: "Sunday batch brew, start to finish in 30s",
      format: "reel", platforms: ["ig", "tiktok"], stage: "idea", owner: weiling, age: 4,
    },
    {
      title: "POV: oat milk at 7am vs 7pm",
      format: "tiktok", platforms: ["tiktok", "ig"], stage: "idea", owner: aisyah, age: 9,
    },
    {
      title: "Latte art fails, rated by our barista",
      format: "reel", platforms: ["ig", "tiktok", "fb"], stage: "shortlist", owner: daniel, age: 6,
      votes: [[0, "keep"], [2, "pass"]],
    },
    {
      title: "Iced oat shaken espresso at home",
      format: "reel", platforms: ["ig", "yt_shorts"], stage: "confirmed", owner: nadia, age: 12,
      hook: "Café shaken espresso, for a fifth of the price.",
      keyMessage: "Oatside Barista Blend holds its texture over ice.",
      cta: "Save this for tomorrow morning",
      shootDate: ahead(3), shootLocation: "Studio B", postDate: ahead(8),
    },
    {
      title: "Carton redesign: what changed and why",
      format: "static", platforms: ["ig", "fb"], stage: "confirmed", owner: weiling, age: 15,
      shootDate: ahead(5), shootLocation: "Office", postDate: ahead(10),
    },
    {
      title: "December menu round-up",
      format: "carousel", platforms: ["ig"], stage: "posted", owner: aisyah, age: 20,
      postDate: ago(5),
    },
  ];

  const yogaIdeas: Seed[] = [
    {
      title: "Instructor rates your “I'm flexible” pose, 1 to 10",
      format: "tiktok", platforms: ["tiktok", "ig"], stage: "idea", owner: daniel, age: 0,
      refs: [{ url: "https://www.tiktok.com/", label: "Reference: TikTok trend link" }],
      votes: [[0, "keep"], [1, "keep"], [2, "keep"]],
    },
    {
      title: "3 stretches for desk necks",
      format: "carousel", platforms: ["ig"], stage: "shortlist", owner: nadia, age: 3,
      voteClosesAt: todaySgtEnd(),
    },
    {
      title: "Day in the life: 6am class instructor",
      format: "reel", platforms: ["ig", "tiktok"], stage: "confirmed", owner: weiling, age: 8,
      shootDate: ahead(2), shootLocation: "Yoga Movement Raffles Place",
    },
  ];

  const mfIdeas: Seed[] = [
    {
      title: "Behind the scenes: how we plan a month of content",
      format: "reel", platforms: ["ig"], stage: "idea", owner: aisyah, age: 2,
    },
  ];

  async function createIdeas(clientId: string, list: Seed[]) {
    for (const s of list) {
      const createdAt = ago(s.age);
      await db.idea.create({
        data: {
          clientId,
          title: s.title,
          format: s.format,
          platforms: s.platforms,
          stage: s.stage,
          ownerId: s.owner.id,
          createdById: s.owner.id,
          hook: s.hook,
          keyMessage: s.keyMessage,
          cta: s.cta,
          notes: s.notes,
          voteClosesAt: s.voteClosesAt,
          shootDate: s.shootDate,
          shootLocation: s.shootLocation,
          postDate: s.postDate,
          createdAt,
          refs: s.refs ? { create: s.refs } : undefined,
          votes: s.votes
            ? { create: s.votes.map(([u, value]) => ({ userId: users[u].id, value })) }
            : undefined,
          comments: s.comments
            ? { create: s.comments.map(([u, body]) => ({ userId: users[u].id, body })) }
            : undefined,
          activities: { create: { userId: s.owner.id, type: "idea.created", createdAt } },
        },
      });
    }
  }

  await createIdeas(oatside.id, oatsideIdeas);
  await createIdeas(yoga.id, yogaIdeas);
  await createIdeas(majorform.id, mfIdeas);
  console.log("Seeded 3 clients, 4 sample team members and sample ideas.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
