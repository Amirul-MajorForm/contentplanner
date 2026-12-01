"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fromDateInput } from "@/lib/dates";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string };

const FormatZ = z.enum(["reel", "tiktok", "carousel", "static"]);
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

const CreateIdeaZ = z.object({
  title: z.string().trim().min(1, "Give the idea a title").max(200),
  clientId: z.string().min(1),
  format: FormatZ,
  platforms: z.array(PlatformZ).max(4),
  refUrl: z.string().trim().max(2000).optional(),
  notes: z.string().trim().max(5000).optional(),
});

export async function createIdea(input: z.input<typeof CreateIdeaZ>): Promise<ActionResult<{ id: string; clientId: string }>> {
  const user = await requireUser();
  const parsed = CreateIdeaZ.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form" };
  const { title, clientId, format, platforms, refUrl, notes } = parsed.data;

  let url: string | undefined;
  if (refUrl) {
    const u = UrlZ.safeParse(refUrl);
    if (!u.success) return { ok: false, error: "The reference link doesn't look like a URL" };
    url = u.data;
  }

  const idea = await db.idea.create({
    data: {
      title, clientId, format, platforms,
      notes: notes || null,
      ownerId: user.id,
      createdById: user.id,
      refs: url ? { create: { url } } : undefined,
      activities: { create: { userId: user.id, type: "idea.created" } },
    },
    select: { id: true, clientId: true },
  });
  revalidateIdea(clientId);
  return { ok: true, data: idea };
}

export async function setStage(ideaId: string, stage: string): Promise<ActionResult> {
  const user = await requireUser();
  const s = StageZ.safeParse(stage);
  if (!s.success) return { ok: false, error: "Unknown stage" };
  const before = await db.idea.findUnique({ where: { id: ideaId }, select: { stage: true, clientId: true } });
  if (!before) return { ok: false, error: "That idea no longer exists" };
  await db.idea.update({ where: { id: ideaId }, data: { stage: s.data } });
  await log(ideaId, user.id, "idea.stage", { from: before.stage, to: s.data });
  revalidateIdea(before.clientId);
  return { ok: true };
}

const TEXT_FIELDS = ["title", "hook", "keyMessage", "cta", "notes", "shootLocation"] as const;
const DATE_FIELDS = ["shootDate", "postDate", "voteClosesAt"] as const;
export type EditableField =
  | (typeof TEXT_FIELDS)[number]
  | (typeof DATE_FIELDS)[number]
  | "ownerId"
  | "format"
  | "platforms"
  | "clientId";

export async function updateIdeaField(ideaId: string, field: EditableField, value: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const idea = await db.idea.findUnique({ where: { id: ideaId }, select: { clientId: true } });
  if (!idea) return { ok: false, error: "That idea no longer exists" };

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
  } else if (field === "ownerId") {
    const id = typeof value === "string" && value ? value : null;
    if (id && !(await db.user.findUnique({ where: { id }, select: { id: true } }))) {
      return { ok: false, error: "Unknown team member" };
    }
    data = { ownerId: id };
  } else if (field === "format") {
    const f = FormatZ.safeParse(value);
    if (!f.success) return { ok: false, error: "Unknown format" };
    data = { format: f.data };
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
  const user = await requireUser();
  const u = UrlZ.safeParse(rawUrl);
  if (!u.success) return { ok: false, error: "That doesn't look like a link" };
  const idea = await db.idea.findUnique({ where: { id: ideaId }, select: { clientId: true } });
  if (!idea) return { ok: false, error: "That idea no longer exists" };
  await db.ideaRef.create({ data: { ideaId, url: u.data, label: label?.trim() || null } });
  await log(ideaId, user.id, "ref.added", { url: u.data });
  revalidateIdea(idea.clientId);
  return { ok: true };
}

export async function removeRef(refId: string): Promise<ActionResult> {
  const user = await requireUser();
  const ref = await db.ideaRef.findUnique({ where: { id: refId }, include: { idea: { select: { clientId: true } } } });
  if (!ref) return { ok: true };
  await db.ideaRef.delete({ where: { id: refId } });
  await log(ref.ideaId, user.id, "ref.removed", { url: ref.url });
  revalidateIdea(ref.idea.clientId);
  return { ok: true };
}
