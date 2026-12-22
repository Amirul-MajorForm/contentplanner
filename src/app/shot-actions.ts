"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { canSeeClient, requireTeam, requireUser } from "@/lib/auth";
import { PASTE_FIELDS, TRACKED_FIELDS } from "@/lib/shots";
import type { ActionResult } from "./actions";

const revalidate = (clientId: string, ideaId: string) => {
  revalidatePath(`/c/${clientId}/ideas/${ideaId}`);
  revalidatePath(`/c/${clientId}/shoots`);
};

const text = (max: number) =>
  z
    .string()
    .max(max)
    .transform((v) => v.trim() || null)
    .nullable();

const ShotPatchZ = z
  .object({
    title: z.string().trim().min(1, "A shot needs a description").max(500),
    shotType: text(60),
    location: text(200),
    notes: text(2000),
    comments: text(2000),
    refUrl: text(1000).refine((v) => v == null || /^https?:\/\/\S+$/i.test(v), "Paste a full link starting with https://"),
    done: z.boolean(),
    voDone: z.boolean(),
    editDone: z.boolean(),
  })
  .partial();
export type ShotPatch = z.input<typeof ShotPatchZ>;

export type ShotRow = {
  id: string;
  title: string;
  shotType: string | null;
  location: string | null;
  notes: string | null;
  comments: string | null;
  refUrl: string | null;
  done: boolean;
  voDone: boolean;
  editDone: boolean;
  createdById: string | null;
};

const SELECT = {
  id: true,
  title: true,
  shotType: true,
  location: true,
  notes: true,
  comments: true,
  refUrl: true,
  done: true,
  voDone: true,
  editDone: true,
  createdById: true,
} as const;

type Who = Awaited<ReturnType<typeof requireUser>>;

/**
 * The team can change any shotlist. A client login can add to the shotlist of an
 * idea shared with their brand (their own briefs are shared from the start).
 */
async function shotlistFor(ideaId: string): Promise<{ user: Who; idea: { clientId: string; shootLocation: string | null } } | { error: string }> {
  const user = await requireUser();
  const idea = await db.idea.findUnique({ where: { id: ideaId }, select: { clientId: true, shootLocation: true, sharedWithClient: true } });
  if (!idea) return { error: "That idea is gone" };
  if (!user.isTeam && (!canSeeClient(user, idea.clientId) || !idea.sharedWithClient)) return { error: "You can't change this shotlist." };
  return { user, idea };
}
const CLIENT_PASTE = new Set<string>(TRACKED_FIELDS);

export async function addShot(ideaId: string, afterId?: string): Promise<ActionResult<{ shot: ShotRow }>> {
  const a = await shotlistFor(ideaId);
  if ("error" in a) return { ok: false, error: a.error };
  const { user, idea } = a;
  const shots = await db.shot.findMany({ where: { ideaId }, orderBy: { position: "asc" }, select: { id: true, position: true } });
  const i = afterId ? shots.findIndex((s) => s.id === afterId) : -1;
  const position =
    i >= 0 && i < shots.length - 1 ? (shots[i].position + shots[i + 1].position) / 2 : (shots[shots.length - 1]?.position ?? 0) + 1000;
  const shot = await db.shot.create({
    data: { ideaId, position, title: "New shot", location: idea.shootLocation || null, createdById: user.id },
    select: SELECT,
  });
  revalidate(idea.clientId, ideaId);
  return { ok: true, data: { shot } };
}

export async function updateShot(shotId: string, patch: ShotPatch): Promise<ActionResult> {
  const user = await requireUser();
  const p = ShotPatchZ.safeParse(patch);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Couldn't save that" };
  const shot = await db.shot.findUnique({
    where: { id: shotId },
    select: { ideaId: true, title: true, notes: true, refUrl: true, comments: true, idea: { select: { clientId: true, sharedWithClient: true } } },
  });
  if (!shot) return { ok: false, error: "That shot is gone" };
  if (!user.isTeam) {
    // Clients can edit the shot, VO, reference and comments of ideas shared with them.
    if (!canSeeClient(user, shot.idea.clientId) || !shot.idea.sharedWithClient) return { ok: false, error: "You don't have access to that." };
    if (Object.keys(p.data).some((k) => !(TRACKED_FIELDS as readonly string[]).includes(k)))
      return { ok: false, error: "Only MajorForm can change that column" };
  }
  const data: Record<string, unknown> = { ...p.data };
  if (p.data.done !== undefined) {
    data.doneAt = p.data.done ? new Date() : null;
    data.doneById = p.data.done ? user.id : null;
  }
  const changes = TRACKED_FIELDS.filter((f) => f in p.data && (p.data[f] ?? null) !== (shot[f] ?? null)).map((f) => ({
    shotId,
    field: f,
    before: shot[f] ?? null,
    after: (p.data[f] as string | null | undefined) ?? null,
    userId: user.id,
  }));
  await db.$transaction([db.shot.update({ where: { id: shotId }, data }), ...(changes.length ? [db.shotChange.createMany({ data: changes })] : [])]);
  revalidate(shot.idea.clientId, shot.ideaId);
  return { ok: true };
}

export async function deleteShot(shotId: string): Promise<ActionResult> {
  const user = await requireUser();
  const shot = await db.shot.findUnique({ where: { id: shotId }, select: { ideaId: true, createdById: true, idea: { select: { clientId: true } } } });
  if (!shot) return { ok: true };
  if (!user.isTeam && (shot.createdById !== user.id || !canSeeClient(user, shot.idea.clientId)))
    return { ok: false, error: "You can only delete shots you added." };
  await db.shot.delete({ where: { id: shotId } });
  revalidate(shot.idea.clientId, shot.ideaId);
  return { ok: true };
}

const PasteZ = z.object({
  start: z.number().int().min(0).max(500),
  rows: z
    .array(z.partialRecord(z.enum(PASTE_FIELDS), z.string().max(2000)))
    .min(1)
    .max(200, "That's more than 200 rows. Paste it in parts."),
});

/**
 * Paste many lines at once, like a spreadsheet: row `start` onwards is overwritten in the
 * pasted columns, and new shots are added at the end for whatever doesn't fit.
 */
export async function pasteShots(
  ideaId: string,
  input: z.input<typeof PasteZ>,
): Promise<ActionResult<{ shots: ShotRow[]; filled: number; added: number; skippedLinks: number }>> {
  const a = await shotlistFor(ideaId);
  if ("error" in a) return { ok: false, error: a.error };
  const { user, idea } = a;
  const p = PasteZ.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Couldn't paste that" };
  const shots = await db.shot.findMany({
    where: { ideaId },
    orderBy: { position: "asc" },
    select: { id: true, position: true, title: true, notes: true, refUrl: true, comments: true },
  });
  if (Math.max(shots.length, p.data.start + p.data.rows.length) > 300)
    return { ok: false, error: "A shotlist can hold 300 shots" };

  let skippedLinks = 0;
  const clean = p.data.rows.map((r) => {
    const out: Record<string, string | null> = {};
    for (const f of PASTE_FIELDS) {
      if (r[f] === undefined) continue;
      // Clients fill the shot, VO, reference and comments columns only.
      if (!user.isTeam && !CLIENT_PASTE.has(f)) continue;
      const v = r[f]!.trim();
      if (f === "title") out.title = v.slice(0, 500) || null;
      else if (f === "refUrl") {
        if (v && !/^https?:\/\/\S+$/i.test(v)) skippedLinks++;
        out.refUrl = v && /^https?:\/\/\S+$/i.test(v) ? v : null;
      } else out[f] = v.slice(0, f === "shotType" ? 60 : f === "location" ? 200 : 2000) || null;
    }
    return out;
  });

  const history = clean.flatMap((data, k) => {
    const ex = shots[p.data.start + k];
    if (!ex) return [];
    return TRACKED_FIELDS.filter((f) => f in data && (f !== "title" || data.title) && (data[f] ?? null) !== (ex[f] ?? null)).map((f) => ({
      shotId: ex.id,
      field: f,
      before: ex[f] ?? null,
      after: data[f] ?? null,
      userId: user.id,
    }));
  });
  let last = shots[shots.length - 1]?.position ?? 0;
  let filled = 0;
  let added = 0;
  await db.$transaction(
    clean.map((data, k) => {
      const i = p.data.start + k;
      const existing = shots[i];
      if (existing) {
        filled++;
        // An empty description never wipes an existing one.
        const { title, ...rest } = data;
        return db.shot.update({ where: { id: existing.id }, data: title ? { ...rest, title } : rest });
      }
      added++;
      last += 1000;
      return db.shot.create({
        data: {
          ideaId,
          position: last,
          location: idea.shootLocation || null,
          ...data,
          title: data.title || `Shot ${i + 1}`,
          createdById: user.id,
        },
      });
    }),
  );
  if (history.length) await db.shotChange.createMany({ data: history });
  revalidate(idea.clientId, ideaId);
  const all = await db.shot.findMany({ where: { ideaId }, orderBy: { position: "asc" }, select: SELECT });
  return { ok: true, data: { shots: all, filled, added, skippedLinks } };
}

const IdsZ = z.array(z.string().min(1).max(40)).min(1).max(300);

/** Delete several shots of one idea at once. */
export async function deleteShots(ideaId: string, ids: string[]): Promise<ActionResult<{ deleted: number }>> {
  await requireTeam(); // clients delete their own rows one at a time
  const p = IdsZ.safeParse(ids);
  if (!p.success) return { ok: false, error: "Pick the shots to delete" };
  const idea = await db.idea.findUnique({ where: { id: ideaId }, select: { clientId: true } });
  if (!idea) return { ok: false, error: "That idea is gone" };
  const r = await db.shot.deleteMany({ where: { ideaId, id: { in: p.data } } });
  revalidate(idea.clientId, ideaId);
  return { ok: true, data: { deleted: r.count } };
}

/** Save a new order. `ids` must be every shot of the idea, in the order wanted. */
export async function reorderShots(ideaId: string, ids: string[]): Promise<ActionResult> {
  await requireTeam();
  const p = IdsZ.safeParse(ids);
  if (!p.success) return { ok: false, error: "Couldn't save the new order" };
  const idea = await db.idea.findUnique({ where: { id: ideaId }, select: { clientId: true, shots: { select: { id: true } } } });
  if (!idea) return { ok: false, error: "That idea is gone" };
  const have = new Set(idea.shots.map((s) => s.id));
  if (have.size !== p.data.length || new Set(p.data).size !== p.data.length || !p.data.every((id) => have.has(id)))
    return { ok: false, error: "The shotlist changed in the meantime. Refresh and try again." };
  await db.$transaction(p.data.map((id, i) => db.shot.update({ where: { id }, data: { position: (i + 1) * 1000 } })));
  revalidate(idea.clientId, ideaId);
  return { ok: true };
}
