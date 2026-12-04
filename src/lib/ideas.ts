import "server-only";
import type { Format, Platform, Stage } from "@prisma/client";
import { db } from "./db";

/** Shape of an idea row in lists. Dates are ISO strings so it can cross to client components. */
export type IdeaListItem = {
  id: string;
  title: string;
  format: Format;
  platforms: Platform[];
  stage: Stage;
  ownerName: string | null;
  notes: string | null;
  createdAt: string;
  voteClosesAt: string | null;
  shootDate: string | null;
  keep: number;
  pass: number;
  comments: number;
  refs: number;
};

export async function listIdeas(clientId: string): Promise<IdeaListItem[]> {
  const rows = await db.idea.findMany({
    where: { clientId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true, title: true, format: true, platforms: true, stage: true, notes: true,
      createdAt: true, voteClosesAt: true, shootDate: true,
      owner: { select: { name: true } },
      votes: { select: { value: true } },
      _count: { select: { comments: true, refs: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    format: r.format,
    platforms: r.platforms,
    stage: r.stage,
    notes: r.notes,
    ownerName: r.owner?.name ?? null,
    createdAt: r.createdAt.toISOString(),
    voteClosesAt: r.voteClosesAt?.toISOString() ?? null,
    shootDate: r.shootDate?.toISOString() ?? null,
    keep: r.votes.filter((v) => v.value === "keep").length,
    pass: r.votes.filter((v) => v.value === "pass").length,
    comments: r._count.comments,
    refs: r._count.refs,
  }));
}

export async function getIdea(id: string) {
  return db.idea.findUnique({
    where: { id },
    include: {
      owner: { select: { id: true, name: true } },
      refs: { orderBy: { createdAt: "asc" } },
      shots: { orderBy: { position: "asc" }, select: { id: true, title: true, shotType: true, notes: true } },
      premise: { select: { id: true, score: true } },
      _count: { select: { shots: true, frameioLinks: true, comments: true } },
    },
  });
}
export type IdeaDetail = NonNullable<Awaited<ReturnType<typeof getIdea>>>;

export async function listClients() {
  return db.client.findMany({ where: { archived: false }, orderBy: { createdAt: "asc" } });
}

/** Team members who can own an idea (excludes seeded sample people once real people exist). */
export async function listTeam() {
  return db.user.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
}
