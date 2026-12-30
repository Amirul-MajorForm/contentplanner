"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { canSeeClient, requireTeam, requireUser } from "@/lib/auth";
import { fromDateInput } from "@/lib/dates";
import { parseBriefShots } from "@/lib/shots";
import { ideaFormats, toIdeaFormat } from "@/lib/constants";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

const FormatZ = z.enum(["reel", "tiktok", "carousel", "static", "video"]);
const PlatformZ = z.enum(["ig", "tiktok", "fb", "yt_shorts"]);
const StageZ = z.enum(["idea", "shortlist", "confirmed", "posted", "archived"]);
const UrlZ = z
  .string()
  .trim()
  .transform((s) => (s && !/^https?:\/\//i.test(s) ? `https://${s}` : s))
  .pipe(z.url({ protocol: /^https?$/ }));

function revalidateIdea(clientId: string) {
  revalidatePath(`/c/${clientId}`, "layout");
}

async function log(ideaId: string, userId: string, type: string, payload?: Prisma.InputJsonValue) {
  await db.activity.create({ data: { ideaId, userId, type, payload } });
}

const Txt = (max: number) => z.string().trim().max(max).optional().default("");
const CreateIdeaZ = z.object({
  title: z.string().trim().min(1, "Give it a title").max(200),
  clientId: z.string().min(1),
  requestType: z.enum(["edit", "idea"]).default("idea"),
  format: FormatZ.optional(),
  formats: z.array(FormatZ).max(5).optional(),
  platforms: z.array(PlatformZ).max(4),
  aspect: z.enum(["9:16", "4:5", "1:1", "16:9", ""]).optional().default(""),
  objective: Txt(2000),
  keyMessage: Txt(1000),
  cta: Txt(500),
  postDate: z.string().max(10).optional().default(""),
  dueDate: z.string().max(10).optional().default(""),
  mustInclude: Txt(3000),
  onScreenText: Txt(2000),
  music: Txt(1000),
  rawLinks: Txt(4000),
  refUrl: Txt(4000),
  shotList: Txt(20000),
  notes: Txt(5000),
});

export type IdeaBrief = { objective?: string; mustInclude?: string; onScreenText?: string; music?: string; avoid?: string; rawLinks?: string[] };

/** One link per line (or separated by spaces); returns the cleaned links, or the first bad one. */
function parseLinks(raw: string): { links: string[]; bad?: string } {
  const links: string[] = [];
  for (const part of raw.split(/[\s,]+/).filter(Boolean)) {
    const u = UrlZ.safeParse(part);
    if (!u.success) return { links, bad: part };
    links.push(u.data);
  }
  return { links: links.slice(0, 30) };
}

/** A new idea or brief. The team adds ideas; a client login sends briefs for its own brand. */
export async function createIdea(input: z.input<typeof CreateIdeaZ>): Promise<ActionResult<{ id: string; clientId: string }>> {
  const user = await requireUser();
  const parsed = CreateIdeaZ.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const d = parsed.data;
  if (!canSeeClient(user, d.clientId)) return { ok: false, error: "You don't have access to that brand." };

  const refs = parseLinks(d.refUrl);
  if (refs.bad) return { ok: false, error: `"${refs.bad.slice(0, 60)}" doesn't look like a link` };
  const raw = parseLinks(d.rawLinks);
  if (raw.bad) return { ok: false, error: `"${raw.bad.slice(0, 60)}" doesn't look like a link` };

  const brief: IdeaBrief = {};
  if (d.objective) brief.objective = d.objective;
  if (d.mustInclude) brief.mustInclude = d.mustInclude;
  if (d.onScreenText) brief.onScreenText = d.onScreenText;
  if (d.music) brief.music = d.music;
  if (raw.links.length) brief.rawLinks = raw.links;
  const fromClient = !user.isTeam;
  // An optional shot list typed or pasted into the brief. Clients fill the shot, VO,
  // reference and comments columns only, the same as on the shotlist itself.
  const shotRows = parseBriefShots(d.shotList).slice(0, 200).map((r, i) => {
    const ref = r.refUrl?.trim();
    return {
      position: (i + 1) * 1000,
      title: (r.title?.trim() || `Shot ${i + 1}`).slice(0, 500),
      notes: r.notes?.trim().slice(0, 2000) || null,
      comments: r.comments?.trim().slice(0, 2000) || null,
      refUrl: ref && /^https?:\/\/\S+$/i.test(ref) ? ref.slice(0, 1000) : null,
      ...(fromClient ? {} : { shotType: r.shotType?.trim().slice(0, 60) || null, location: r.location?.trim().slice(0, 200) || null }),
      createdById: user.id,
    };
  });
  // An edit-only client's brief is already decided: it goes straight into the edit queue.
  const editOnly = fromClient && (await db.client.findUnique({ where: { id: d.clientId }, select: { editOnly: true } }))?.editOnly;

  const idea = await db.idea.create({
    data: {
      title: d.title,
      clientId: d.clientId,
      ...(() => {
        const formats = ideaFormats({ format: d.format ?? "video", formats: d.formats });
        return { format: formats[0] ?? "video", formats: formats.length ? formats : ["video" as const] };
      })(),
      platforms: d.platforms,
      requestType: d.requestType,
      aspect: d.aspect || null,
      keyMessage: d.keyMessage || null,
      cta: d.cta || null,
      notes: d.notes || null,
      postDate: d.postDate ? fromDateInput(d.postDate) : null,
      dueDate: d.dueDate ? fromDateInput(d.dueDate) : null,
      brief: Object.keys(brief).length ? (brief as Prisma.InputJsonValue) : undefined,
      fromClient,
      ...(editOnly ? { stage: "confirmed" as const } : {}),
      // A client's brief is theirs to see from the start, and counts as approved by them.
      sharedWithClient: fromClient,
      ...(fromClient ? { clientDecision: "approved" as const, clientDecidedAt: new Date(), clientDecidedById: user.id } : {}),
      ownerId: fromClient ? null : user.id,
      createdById: user.id,
      refs: refs.links.length ? { create: refs.links.map((url) => ({ url })) } : undefined,
      shots: shotRows.length ? { create: shotRows } : undefined,
      activities: { create: { userId: user.id, type: fromClient ? "idea.briefed" : "idea.created" } },
    },
    select: { id: true, clientId: true },
  });
  revalidateIdea(d.clientId);
  return { ok: true, data: idea };
}

export async function setStage(ideaId: string, stage: string): Promise<ActionResult> {
  const user = await requireTeam();
  const s = StageZ.safeParse(stage);
  if (!s.success) return { ok: false, error: "Unknown stage" };
  const before = await db.idea.findUnique({ where: { id: ideaId }, select: { stage: true, clientId: true } });
  if (!before) return { ok: false, error: "That idea no longer exists" };
  await db.idea.update({ where: { id: ideaId }, data: { stage: s.data } });
  await log(ideaId, user.id, "idea.stage", { from: before.stage, to: s.data });
  revalidateIdea(before.clientId);
  return { ok: true };
}

/** Team only. Removes the idea with its comments, votes, shot list and history; edits, carousels and premises made from it are kept and unlinked. */
export async function deleteIdea(ideaId: string): Promise<ActionResult> {
  await requireTeam();
  const idea = await db.idea.findUnique({ where: { id: ideaId }, select: { clientId: true } });
  if (!idea) return { ok: true };
  await db.idea.delete({ where: { id: ideaId } });
  revalidateIdea(idea.clientId);
  return { ok: true };
}

const TEXT_FIELDS = ["title", "hook", "keyMessage", "cta", "notes", "shootLocation", "driveNote"] as const;
const DATE_FIELDS = ["shootDate", "postDate", "voteClosesAt"] as const;
export type EditableField =
  | (typeof TEXT_FIELDS)[number]
  | (typeof DATE_FIELDS)[number]
  | "ownerId"
  | "format"
  | "platforms"
  | "clientId"
  | "driveUrl"
  | "formats";

/** Fields a client login may change on an idea they can see. Owner, brand and voting stay with the team. */
const CLIENT_FIELDS: readonly EditableField[] = [
  "title", "hook", "keyMessage", "cta", "notes", "shootLocation", "shootDate", "postDate", "format", "formats", "platforms", "driveUrl", "driveNote",
];

/** The signed-in user, if they may edit this idea: any team member, or a client login for an idea shared with them or sent by them. */
async function ideaEditor(ideaId: string) {
  const user = await requireUser();
  const idea = await db.idea.findUnique({ where: { id: ideaId }, select: { clientId: true, sharedWithClient: true, fromClient: true } });
  if (!idea || !canSeeClient(user, idea.clientId)) return null;
  if (!user.isTeam && !idea.sharedWithClient && !idea.fromClient) return null;
  return { user, idea };
}

export async function updateIdeaField(ideaId: string, field: EditableField, value: unknown): Promise<ActionResult> {
  const ed = await ideaEditor(ideaId);
  if (!ed) return { ok: false, error: "That idea no longer exists" };
  const { user, idea } = ed;
  if (!user.isTeam && !CLIENT_FIELDS.includes(field)) return { ok: false, error: "That field can't be edited" };

  let data: Prisma.IdeaUncheckedUpdateInput;
  if ((TEXT_FIELDS as readonly string[]).includes(field)) {
    const v = z.string().max(5000).safeParse(value ?? "");
    if (!v.success) return { ok: false, error: "That text is too long" };
    const text = v.data.trim();
    if (field === "title" && !text) return { ok: false, error: "The title can't be empty" };
    data = { [field]: text || null };
  } else if ((DATE_FIELDS as readonly string[]).includes(field)) {
    const raw = typeof value === "string" ? value : "";
    const d = raw ? fromDateInput(raw) : null;
    if (raw && !d) return { ok: false, error: "That date doesn't look right" };
    data = { [field]: d };
  } else if (field === "driveUrl") {
    const raw = typeof value === "string" ? value.trim() : "";
    if (!raw) data = { driveUrl: null };
    else {
      const u = UrlZ.safeParse(raw);
      if (!u.success) return { ok: false, error: "That doesn't look like a link" };
      data = { driveUrl: u.data };
    }
  } else if (field === "ownerId") {
    const id = typeof value === "string" && value ? value : null;
    if (id && !(await db.user.findUnique({ where: { id }, select: { id: true } }))) {
      return { ok: false, error: "Unknown team member" };
    }
    data = { ownerId: id };
  } else if (field === "format") {
    const f = FormatZ.safeParse(value);
    if (!f.success) return { ok: false, error: "Unknown format" };
    data = { format: toIdeaFormat(f.data), formats: [toIdeaFormat(f.data)] };
  } else if (field === "formats") {
    const f = z.array(FormatZ).safeParse(value);
    if (!f.success) return { ok: false, error: "Unknown format" };
    const formats = ideaFormats({ format: "video", formats: f.data });
    if (!formats.length) return { ok: false, error: "Pick at least one format" };
    data = { formats, format: formats[0] };
  } else if (field === "platforms") {
    const p = z.array(PlatformZ).safeParse(value);
    if (!p.success) return { ok: false, error: "Unknown platform" };
    data = { platforms: [...new Set(p.data)] };
  } else if (field === "clientId") {
    const id = String(value ?? "");
    if (!(await db.client.findUnique({ where: { id }, select: { id: true } }))) return { ok: false, error: "Unknown client" };
    data = { clientId: id };
  } else {
    return { ok: false, error: "That field can't be edited" };
  }

  await db.idea.update({ where: { id: ideaId }, data });
  await log(ideaId, user.id, "idea.updated", { field });
  revalidateIdea(idea.clientId);
  if (field === "clientId") revalidateIdea(String(value));
  return { ok: true };
}

export async function addRef(ideaId: string, rawUrl: string, label?: string): Promise<ActionResult> {
  const u = UrlZ.safeParse(rawUrl);
  if (!u.success) return { ok: false, error: "That doesn't look like a link" };
  const ed = await ideaEditor(ideaId);
  if (!ed) return { ok: false, error: "That idea no longer exists" };
  const { user, idea } = ed;
  await db.ideaRef.create({ data: { ideaId, url: u.data, label: label?.trim().slice(0, 500) || null } });
  await log(ideaId, user.id, "ref.added", { url: u.data });
  revalidateIdea(idea.clientId);
  return { ok: true };
}

/** Change a reference link or its note (stored as the ref's label). */
export async function updateRef(refId: string, rawUrl: string, note: string | null): Promise<ActionResult> {
  const u = UrlZ.safeParse(rawUrl);
  if (!u.success) return { ok: false, error: "That doesn't look like a link" };
  const ref = await db.ideaRef.findUnique({ where: { id: refId }, select: { ideaId: true } });
  if (!ref) return { ok: false, error: "That link no longer exists" };
  const ed = await ideaEditor(ref.ideaId);
  if (!ed) return { ok: false, error: "That idea no longer exists" };
  await db.ideaRef.update({ where: { id: refId }, data: { url: u.data, label: note?.trim().slice(0, 500) || null } });
  await log(ref.ideaId, ed.user.id, "ref.updated", { url: u.data });
  revalidateIdea(ed.idea.clientId);
  return { ok: true };
}

export async function removeRef(refId: string): Promise<ActionResult> {
  const ref = await db.ideaRef.findUnique({ where: { id: refId }, include: { idea: { select: { clientId: true } } } });
  if (!ref) return { ok: true };
  const ed = await ideaEditor(ref.ideaId);
  if (!ed) return { ok: false, error: "That idea no longer exists" };
  const { user } = ed;
  await db.ideaRef.delete({ where: { id: refId } });
  await log(ref.ideaId, user.id, "ref.removed", { url: ref.url });
  revalidateIdea(ref.idea.clientId);
  return { ok: true };
}
