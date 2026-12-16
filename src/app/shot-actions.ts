"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requireTeam } from "@/lib/auth";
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
};

const SELECT = { id: true, title: true, shotType: true, location: true, notes: true, comments: true, refUrl: true, done: true, voDone: true, editDone: true } as const;

export async function addShot(ideaId: string, afterId?: string): Promise<ActionResult<{ shot: ShotRow }>> {
  await requireTeam();
  const idea = await db.idea.findUnique({ where: { id: ideaId }, select: { clientId: true, shootLocation: true } });
  if (!idea) return { ok: false, error: "That idea is gone" };
  const shots = await db.shot.findMany({ where: { ideaId }, orderBy: { position: "asc" }, select: { id: true, position: true } });
  const i = afterId ? shots.findIndex((s) => s.id === afterId) : -1;
  const position =
    i >= 0 && i < shots.length - 1 ? (shots[i].position + shots[i + 1].position) / 2 : (shots[shots.length - 1]?.position ?? 0) + 1000;
  const shot = await db.shot.create({
    data: { ideaId, position, title: "New shot", location: idea.shootLocation || null },
    select: SELECT,
  });
  revalidate(idea.clientId, ideaId);
  return { ok: true, data: { shot } };
}

export async function updateShot(shotId: string, patch: ShotPatch): Promise<ActionResult> {
  const user = await requireTeam();
  const p = ShotPatchZ.safeParse(patch);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Couldn't save that" };
  const shot = await db.shot.findUnique({ where: { id: shotId }, select: { ideaId: true, idea: { select: { clientId: true } } } });
  if (!shot) return { ok: false, error: "That shot is gone" };
  const data: Record<string, unknown> = { ...p.data };
  if (p.data.done !== undefined) {
    data.doneAt = p.data.done ? new Date() : null;
    data.doneById = p.data.done ? user.id : null;
  }
  await db.shot.update({ where: { id: shotId }, data });
  revalidate(shot.idea.clientId, shot.ideaId);
  return { ok: true };
}

export async function deleteShot(shotId: string): Promise<ActionResult> {
  await requireTeam();
  const shot = await db.shot.findUnique({ where: { id: shotId }, select: { ideaId: true, idea: { select: { clientId: true } } } });
  if (!shot) return { ok: true };
  await db.shot.delete({ where: { id: shotId } });
  revalidate(shot.idea.clientId, shot.ideaId);
  return { ok: true };
}
