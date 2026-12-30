import "server-only";
import { ideaFormats } from "./constants";
import type { ShotChangeItem } from "./shots";
import type { Format, Platform, Stage } from "@prisma/client";
import { db } from "./db";

/** Shape of an idea row in lists. Dates are ISO strings so it can cross to client components. */
export type IdeaListItem = {
  id: string;
  title: string;
  format: Format;
  /** All the formats this idea is made in, in picker order. */
  formats: Format[];
  platforms: Platform[];
  stage: Stage;
  ownerName: string | null;
  notes: string | null;
  createdAt: string;
  voteClosesAt: string | null;
  shootDate: string | null;
  postDate: string | null;
  keep: number;
  pass: number;
  comments: number;
  refs: number;
  sharedWithClient: boolean;
  clientDecision: "approved" | "changes_requested" | null;
  hook: string | null;
  fromClient: boolean;
  requestType: string | null;
  dueDate: string | null;
  tags: string[];
  /** Team only: the critic's last score out of 50 */
  critiqueScore: number | null;
};

/** `forClient`: only ideas shared with the client, counting only comments they can see. */
export async function listIdeas(clientId: string, forClient = false): Promise<IdeaListItem[]> {
  const rows = await db.idea.findMany({
    where: { clientId, ...(forClient ? { sharedWithClient: true, stage: { not: "archived" } } : {}) },
    orderBy: { createdAt: "desc" },
    select: {
      id: true, title: true, format: true, platforms: true, stage: true, notes: true,
      createdAt: true, voteClosesAt: true, shootDate: true, postDate: true, sharedWithClient: true, clientDecision: true, hook: true,
      fromClient: true, requestType: true, dueDate: true, critiqueScore: true, tags: true, formats: true,
      owner: { select: { name: true } },
      votes: { select: { value: true } },
      _count: { select: { comments: forClient ? { where: { internal: false } } : true, refs: true } },
    },
  });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    format: r.format,
    formats: ideaFormats(r),
    platforms: r.platforms,
    stage: r.stage,
    notes: r.notes,
    ownerName: r.owner?.name ?? null,
    createdAt: r.createdAt.toISOString(),
    voteClosesAt: r.voteClosesAt?.toISOString() ?? null,
    shootDate: r.shootDate?.toISOString() ?? null,
    postDate: r.postDate?.toISOString() ?? null,
    keep: r.votes.filter((v) => v.value === "keep").length,
    pass: r.votes.filter((v) => v.value === "pass").length,
    comments: r._count.comments,
    refs: r._count.refs,
    sharedWithClient: r.sharedWithClient,
    clientDecision: r.clientDecision,
    hook: r.hook,
    fromClient: r.fromClient,
    requestType: r.requestType,
    dueDate: r.dueDate?.toISOString() ?? null,
    critiqueScore: forClient ? null : r.critiqueScore,
    tags: r.tags,
  }));
}

export async function getIdea(id: string, forClient = false) {
  return db.idea.findUnique({
    where: { id },
    include: {
      comments: {
        where: forClient ? { internal: false } : {},
        orderBy: { createdAt: "asc" },
        include: { user: { select: { id: true, name: true, role: true, avatarColor: true, avatarIcon: true } } },
      },
      clientDecidedBy: { select: { name: true } },
      owner: { select: { id: true, name: true } },
      refs: { orderBy: { createdAt: "asc" } },
      shots: {
        orderBy: { position: "asc" },
        select: { id: true, title: true, shotType: true, notes: true, location: true, refUrl: true, comments: true, done: true, voDone: true, editDone: true, createdById: true },
      },
      premise: { select: { id: true, score: true } },
      _count: { select: { shots: true, frameioLinks: true, comments: true } },
    },
  });
}
export type IdeaDetail = NonNullable<Awaited<ReturnType<typeof getIdea>>>;

export async function listClients() {
  return db.client.findMany({ where: { archived: false }, orderBy: { createdAt: "asc" } });
}

/** Who can be tagged in a brand's comments: the team, then the brand's client logins. */
export async function mentionPeople(clientId: string) {
  const rows = await db.user.findMany({
    where: {
      disabled: false,
      NOT: { email: { endsWith: "@team.local" } },
      OR: [{ role: { in: ["admin", "member"] } }, { role: "client", clientId }],
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true, role: true },
  });
  return rows
    .map((u) => ({ id: u.id, name: u.name, isClient: u.role === "client" }))
    .sort((a, b) => Number(a.isClient) - Number(b.isClient));
}

/** Team members who can own an idea (no client logins). */
export async function listTeam() {
  return db.user.findMany({
    where: { role: { in: ["admin", "member"] }, disabled: false, NOT: { email: { endsWith: "@team.local" } } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}

/** Cell edit history per shot, newest first (team view). */
export async function shotHistory(ideaId: string): Promise<Record<string, ShotChangeItem[]>> {
  const rows = await db.shotChange.findMany({
    where: { shot: { ideaId } },
    orderBy: { createdAt: "desc" },
    take: 1000,
    include: { user: { select: { name: true, role: true } } },
  });
  const out: Record<string, ShotChangeItem[]> = {};
  for (const r of rows) {
    (out[r.shotId] ??= []).push({
      field: r.field as ShotChangeItem["field"],
      before: r.before,
      after: r.after,
      by: r.user?.name ?? "Someone",
      isClient: r.user?.role === "client",
      at: r.createdAt.toISOString(),
    });
  }
  return out;
}
