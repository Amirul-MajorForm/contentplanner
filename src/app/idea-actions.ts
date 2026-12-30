"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { canSeeClient, requireTeam, requireUser } from "@/lib/auth";
import type { ActionResult } from "./actions";
import { notifyComment } from "@/lib/notify";

const NO_ACCESS = { ok: false as const, error: "You don't have access to that." };
const revalidate = (clientId: string) => revalidatePath(`/c/${clientId}`, "layout");

/** The idea, if this person may see it: team sees all; a client login sees its brand's shared ideas. */
async function visibleIdea(ideaId: string) {
  const user = await requireUser();
  const idea = await db.idea.findUnique({ where: { id: ideaId }, select: { id: true, clientId: true, stage: true, sharedWithClient: true } });
  if (!idea || !canSeeClient(user, idea.clientId) || (!user.isTeam && !idea.sharedWithClient)) return { user, idea: null };
  return { user, idea };
}

export async function setIdeaShared(ideaId: string, shared: boolean): Promise<ActionResult> {
  const user = await requireTeam();
  const idea = await db.idea.findUnique({ where: { id: ideaId }, select: { clientId: true } });
  if (!idea) return { ok: false, error: "That idea no longer exists" };
  await db.idea.update({ where: { id: ideaId }, data: { sharedWithClient: shared } });
  await db.activity.create({ data: { ideaId, userId: user.id, type: shared ? "idea.shared" : "idea.unshared" } });
  revalidate(idea.clientId);
  return { ok: true };
}

const CommentZ = z.object({
  body: z.string().trim().min(1, "Write a comment").max(4000),
  internal: z.boolean().optional(),
  parentId: z.string().nullish(),
});

export async function addIdeaComment(ideaId: string, input: z.input<typeof CommentZ>): Promise<ActionResult> {
  const p = CommentZ.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the comment" };
  const { user, idea } = await visibleIdea(ideaId);
  if (!idea) return NO_ACCESS;
  let internal = user.isTeam && Boolean(p.data.internal);
  let parentId: string | null = null;
  if (p.data.parentId) {
    // A reply joins the thread's first comment and takes its visibility (team-only stays team-only).
    const parent = await db.comment.findUnique({ where: { id: p.data.parentId }, select: { id: true, ideaId: true, parentId: true, internal: true } });
    if (!parent || parent.ideaId !== ideaId || (parent.internal && !user.isTeam)) return { ok: false, error: "That comment no longer exists" };
    parentId = parent.parentId ?? parent.id;
    internal = parent.internal;
  }
  const created = await db.comment.create({ data: { ideaId, userId: user.id, body: p.data.body, internal, parentId } });
  const info = await db.idea.findUnique({ where: { id: ideaId }, select: { title: true, sharedWithClient: true } });
  const thread = parentId ? await db.comment.findMany({ where: { OR: [{ id: parentId }, { parentId }] }, select: { userId: true } }) : [];
  await notifyComment({
    actorId: user.id,
    clientId: idea.clientId,
    body: p.data.body,
    internal,
    clientCanSee: !!info?.sharedWithClient,
    title: info?.title ?? "an idea",
    ideaId,
    href: `/c/${idea.clientId}/ideas/${ideaId}#cmt-${created.id}`,
    commentId: created.id,
    threadUserIds: thread.map((t) => t.userId),
  });
  await db.idea.update({ where: { id: ideaId }, data: { updatedAt: new Date() } });
  revalidate(idea.clientId);
  return { ok: true };
}

export async function deleteIdeaComment(commentId: string): Promise<ActionResult> {
  const user = await requireUser();
  const c = await db.comment.findUnique({ where: { id: commentId }, include: { idea: { select: { clientId: true } } } });
  if (!c) return { ok: true };
  if (c.userId !== user.id) return { ok: false, error: "You can only delete your own comments" };
  await db.comment.delete({ where: { id: commentId } });
  revalidate(c.idea.clientId);
  return { ok: true };
}

/**
 * The client's call on an idea. Approving moves an idea that's still being explored to Confirmed,
 * so it shows up in Shoots. Asking for changes needs a note, which is posted as a comment.
 * Team members can clear a decision (decision = null) once they've reworked the idea.
 */
export async function decideIdea(ideaId: string, decision: "approved" | "changes_requested" | null, note?: string): Promise<ActionResult> {
  const { user, idea } = await visibleIdea(ideaId);
  if (!idea) return NO_ACCESS;
  if (decision === null && !user.isTeam) return NO_ACCESS;
  const text = note?.trim() ?? "";
  if (decision === "changes_requested" && !text) return { ok: false, error: "Say what you'd like changed" };
  if (text.length > 4000) return { ok: false, error: "Keep the note under 4000 characters" };

  await db.idea.update({
    where: { id: ideaId },
    data: {
      clientDecision: decision,
      clientDecidedAt: decision ? new Date() : null,
      clientDecidedById: decision ? user.id : null,
      ...(decision === "approved" && (idea.stage === "idea" || idea.stage === "shortlist") ? { stage: "confirmed" as const } : {}),
    },
  });
  if (text) {
    const prefix = decision === "approved" ? "Approved: " : decision === "changes_requested" ? "Changes requested: " : "";
    await db.comment.create({ data: { ideaId, userId: user.id, body: `${prefix}${text}` } });
  }
  await db.activity.create({ data: { ideaId, userId: user.id, type: "idea.decision", payload: { decision: decision ?? "cleared" } } });
  revalidate(idea.clientId);
  return { ok: true };
}
