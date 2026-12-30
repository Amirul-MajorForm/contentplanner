"use server";

import { headers } from "next/headers";
import { notifyComment } from "@/lib/notify";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { canSeeClient, requireTeam, requireUser } from "@/lib/auth";
import { deleteObject, deletePrefix, ensureBucketCors, putStream, objectSize, storageMode, uploadTarget } from "@/lib/storage";
import type { ActionResult } from "./actions";

const revalidate = (clientId: string) => revalidatePath(`/c/${clientId}`, "layout");
const MAX_BYTES = 4 * 1024 ** 3;
const StatusZ = z.enum(["in_progress", "in_review", "changes_requested", "approved"]);

const NO_ACCESS = { ok: false as const, error: "You don't have access to that." };
type Viewer = Awaited<ReturnType<typeof requireUser>>;
/** Team sees every edit; a client login sees its own brand's shared edits. */
const canSeeEdit = (u: Viewer, e: { clientId: string; sharedWithClient: boolean }) =>
  u.isTeam || (canSeeClient(u, e.clientId) && e.sharedWithClient);

async function logIdea(ideaId: string | null, userId: string, type: string, payload?: Record<string, string | number>) {
  if (ideaId) await db.activity.create({ data: { ideaId, userId, type, payload } });
}

function ext(fileName: string, contentType: string) {
  const fromName = /\.([a-z0-9]{2,5})$/i.exec(fileName)?.[1]?.toLowerCase();
  if (fromName) return fromName;
  return contentType.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "mp4";
}

const StartZ = z.object({
  clientId: z.string().min(1),
  editId: z.string().optional(),
  title: z.string().trim().max(200).optional(),
  ideaId: z.string().nullable().optional(),
  fileName: z.string().trim().min(1).max(300),
  contentType: z.string().regex(/^video\//, "Choose a video file"),
  sizeBytes: z.number().int().positive().max(MAX_BYTES, "Videos up to 4 GB"),
  durationSec: z.number().positive().nullable().optional(),
  width: z.number().int().positive().nullable().optional(),
  height: z.number().int().positive().nullable().optional(),
  withThumb: z.boolean(),
});

export type UploadTicket = {
  editId: string;
  versionId: string;
  number: number;
  video: { direct: string | null; proxy: string };
  thumb: { direct: string | null; proxy: string } | null;
};

/** Creates the edit (or a new version) and returns where the browser should upload. */
export async function startUpload(input: z.input<typeof StartZ>): Promise<ActionResult<UploadTicket>> {
  const user = await requireTeam();
  if (storageMode() === "off") return { ok: false, error: "Video storage isn't set up yet. Add the Railway bucket variables." };
  const p = StartZ.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the upload" };
  const d = p.data;

  let editId = d.editId;
  if (editId) {
    const e = await db.edit.findUnique({ where: { id: editId }, select: { clientId: true } });
    if (!e || e.clientId !== d.clientId) return { ok: false, error: "That edit no longer exists" };
  } else {
    if (d.ideaId) {
      const idea = await db.idea.findUnique({ where: { id: d.ideaId }, select: { clientId: true } });
      if (!idea || idea.clientId !== d.clientId) return { ok: false, error: "That idea no longer exists" };
    }
    const title = d.title || d.fileName.replace(/\.[^.]+$/, "");
    const e = await db.edit.create({
      data: { clientId: d.clientId, ideaId: d.ideaId || null, title: title.slice(0, 200), createdById: user.id },
    });
    editId = e.id;
  }

  const version = await db.$transaction(async (tx) => {
    const max = await tx.editVersion.aggregate({ where: { editId }, _max: { number: true } });
    const number = (max._max.number ?? 0) + 1;
    const base = `edits/${editId}/v${number}-${Date.now().toString(36)}`;
    return tx.editVersion.create({
      data: {
        editId: editId!,
        number,
        storageKey: `${base}/video.${ext(d.fileName, d.contentType)}`,
        thumbKey: d.withThumb ? `${base}/thumb.jpg` : null,
        fileName: d.fileName,
        contentType: d.contentType,
        sizeBytes: BigInt(d.sizeBytes),
        durationSec: d.durationSec ?? null,
        width: d.width ?? null,
        height: d.height ?? null,
        uploadedById: user.id,
      },
    });
  });

  const origin = (await headers()).get("origin");
  const corsOk = await ensureBucketCors(origin);
  const video = await uploadTarget(version.storageKey, d.contentType);
  const thumb = version.thumbKey ? await uploadTarget(version.thumbKey, "image/jpeg") : null;
  if (!corsOk) {
    video.direct = null;
    if (thumb) thumb.direct = null;
  }
  return { ok: true, data: { editId: editId!, versionId: version.id, number: version.number, video, thumb } };
}

/** Marks a version as uploaded once the file is really in storage. */
export async function finishUpload(versionId: string): Promise<ActionResult<{ editId: string; number: number }>> {
  const user = await requireTeam();
  const v = await db.editVersion.findUnique({ where: { id: versionId }, include: { edit: true } });
  if (!v) return { ok: false, error: "That upload no longer exists" };
  const size = await objectSize(v.storageKey);
  if (size == null) return { ok: false, error: "The file didn't arrive. Try uploading again." };
  const thumbOk = v.thumbKey ? (await objectSize(v.thumbKey)) != null : false;
  await db.editVersion.update({
    where: { id: v.id },
    data: { uploaded: true, sizeBytes: BigInt(size), thumbKey: thumbOk ? v.thumbKey : null },
  });
  await db.edit.update({ where: { id: v.editId }, data: { status: "in_review" } });
  await logIdea(v.edit.ideaId, user.id, "edit.uploaded", { editId: v.editId, version: v.number });
  revalidate(v.edit.clientId);
  return { ok: true, data: { editId: v.editId, number: v.number } };
}

/** Removes an upload that was cancelled or failed. Drops the edit too if it has nothing else. */
export async function cancelUpload(versionId: string): Promise<ActionResult> {
  await requireTeam();
  const v = await db.editVersion.findUnique({ where: { id: versionId } });
  if (!v || v.uploaded) return { ok: true };
  await db.editVersion.delete({ where: { id: v.id } });
  await deletePrefix(v.storageKey.replace(/\/[^/]+$/, "/"));
  const left = await db.editVersion.count({ where: { editId: v.editId } });
  if (!left) await db.edit.delete({ where: { id: v.editId } });
  return { ok: true };
}

export async function setEditStatus(editId: string, status: string, versionId?: string): Promise<ActionResult> {
  const user = await requireUser();
  const s = StatusZ.safeParse(status);
  if (!s.success) return { ok: false, error: "Unknown status" };
  const e = await db.edit.findUnique({ where: { id: editId } });
  if (!e) return { ok: false, error: "That edit no longer exists" };
  if (!canSeeEdit(user, e)) return NO_ACCESS;
  if (!user.isTeam && s.data !== "approved" && s.data !== "changes_requested") return NO_ACCESS;
  let approved: { approvedVersionId: string | null; approvedAt: Date | null; approvedById: string | null } = {
    approvedVersionId: e.approvedVersionId,
    approvedAt: e.approvedAt,
    approvedById: e.approvedById,
  };
  if (s.data === "approved") {
    const v = versionId
      ? await db.editVersion.findFirst({ where: { id: versionId, editId, uploaded: true } })
      : await db.editVersion.findFirst({ where: { editId, uploaded: true }, orderBy: { number: "desc" } });
    if (!v) return { ok: false, error: "No version to approve" };
    approved = { approvedVersionId: v.id, approvedAt: new Date(), approvedById: user.id };
  }
  await db.edit.update({ where: { id: editId }, data: { status: s.data, ...approved } });
  await logIdea(e.ideaId, user.id, "edit.status", { editId, status: s.data });
  revalidate(e.clientId);
  return { ok: true };
}

const UpdateZ = z.object({
  title: z.string().trim().min(1, "Give the edit a title").max(200).optional(),
  ideaId: z.string().nullable().optional(),
  sharedWithClient: z.boolean().optional(),
  finalDriveUrl: z
    .string()
    .trim()
    .max(2000)
    .refine((u) => u === "" || /^https?:\/\/\S+$/i.test(u), "Paste the full link, starting with https://")
    .transform((u) => u || null)
    .nullable()
    .optional(),
  caption: z.string().trim().max(5000, "Keep the caption under 5,000 characters").transform((t) => t || null).nullable().optional(),
  script: z.string().trim().max(30000, "That script is too long").transform((t) => t || null).nullable().optional(),
});

export async function updateEdit(editId: string, input: z.input<typeof UpdateZ>): Promise<ActionResult> {
  await requireTeam();
  const p = UpdateZ.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the details" };
  const e = await db.edit.findUnique({ where: { id: editId } });
  if (!e) return { ok: false, error: "That edit no longer exists" };
  if (p.data.ideaId) {
    const idea = await db.idea.findUnique({ where: { id: p.data.ideaId }, select: { clientId: true } });
    if (!idea || idea.clientId !== e.clientId) return { ok: false, error: "That idea no longer exists" };
  }
  await db.edit.update({ where: { id: editId }, data: p.data });
  revalidate(e.clientId);
  return { ok: true };
}

export async function deleteEdit(editId: string): Promise<ActionResult> {
  await requireTeam();
  const e = await db.edit.findUnique({ where: { id: editId } });
  if (!e) return { ok: true };
  await db.edit.delete({ where: { id: editId } });
  await deletePrefix(`edits/${editId}/`);
  revalidate(e.clientId);
  return { ok: true };
}

/** Replace a version's thumbnail with a frame grabbed in the browser (JPEG, sent as form data). */
export async function setThumbnail(form: FormData): Promise<ActionResult> {
  await requireTeam();
  const versionId = String(form.get("versionId") ?? "");
  const timeSec = Number(form.get("timeSec"));
  const file = form.get("file");
  if (!(file instanceof Blob) || file.type !== "image/jpeg" || file.size > 2 * 1024 * 1024) return { ok: false, error: "That frame couldn't be saved" };
  const v = await db.editVersion.findUnique({ where: { id: versionId }, include: { edit: true } });
  if (!v) return { ok: false, error: "That version no longer exists" };
  const key = `${v.storageKey.replace(/\/[^/]+$/, "")}/thumb-${Date.now()}.jpg`;
  await putStream(key, file.stream(), "image/jpeg");
  const old = v.thumbKey;
  await db.editVersion.update({ where: { id: v.id }, data: { thumbKey: key, thumbTimeSec: Number.isFinite(timeSec) ? timeSec : null } });
  await db.edit.update({ where: { id: v.editId }, data: { updatedAt: new Date() } });
  if (old && old !== key) await deleteObject(old);
  revalidate(v.edit.clientId);
  return { ok: true };
}

// ==========================================================================
// Comments
// ==========================================================================

const unit = z.number().min(0).max(1);
const ShapeZ = z.object({ t: z.enum(["arrow", "box"]), x1: unit, y1: unit, x2: unit, y2: unit });

const CommentZ = z.object({
  body: z.string().trim().min(1, "Write a comment").max(4000),
  timeSec: z.number().min(0).nullable(),
  parentId: z.string().nullable(),
  annotation: z.array(ShapeZ).max(20).nullable().optional(),
  /** Team-only note (ignored for client logins). */
  internal: z.boolean().optional(),
});

export async function addComment(versionId: string, input: z.input<typeof CommentZ>): Promise<ActionResult> {
  const user = await requireUser();
  const p = CommentZ.safeParse(input);
  if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the comment" };
  const v = await db.editVersion.findUnique({ where: { id: versionId }, include: { edit: true } });
  if (!v) return { ok: false, error: "That version no longer exists" };
  if (!canSeeEdit(user, v.edit)) return NO_ACCESS;
  let internal = user.isTeam && Boolean(p.data.internal);
  if (p.data.parentId) {
    const parent = await db.editComment.findUnique({ where: { id: p.data.parentId } });
    if (!parent || parent.versionId !== versionId || (!user.isTeam && parent.internal)) return { ok: false, error: "That comment no longer exists" };
    internal = parent.internal; // replies stay in their thread's audience
  }
  const created = await db.editComment.create({
    data: {
      versionId,
      userId: user.id,
      body: p.data.body,
      parentId: p.data.parentId,
      internal,
      // Replies take their thread's time.
      timeSec: p.data.parentId ? null : p.data.timeSec,
      // Drawings belong to a moment, so only on a top-level, time-pinned comment.
      ...(p.data.annotation?.length && !p.data.parentId && p.data.timeSec != null ? { annotation: p.data.annotation } : {}),
    },
  });
  await db.edit.update({ where: { id: v.editId }, data: { updatedAt: new Date() } });
  const thread = p.data.parentId
    ? await db.editComment.findMany({ where: { OR: [{ id: p.data.parentId }, { parentId: p.data.parentId }] }, select: { userId: true } })
    : [];
  await notifyComment({
    actorId: user.id,
    clientId: v.edit.clientId,
    body: p.data.body,
    internal,
    clientCanSee: v.edit.sharedWithClient,
    title: `${v.edit.title} (v${v.number})`,
    editId: v.editId,
    href: `/c/${v.edit.clientId}/edits/${v.editId}?v=${v.number}#c-${p.data.parentId ?? created.id}`,
    // Point at the thread, which is what the review page can scroll to.
    commentId: p.data.parentId ?? created.id,
    threadUserIds: thread.map((t) => t.userId),
  });
  revalidate(v.edit.clientId);
  return { ok: true };
}

export async function setCommentResolved(commentId: string, resolved: boolean): Promise<ActionResult> {
  const user = await requireUser();
  const c = await db.editComment.findUnique({ where: { id: commentId }, include: { version: { include: { edit: true } } } });
  if (!c) return { ok: false, error: "That comment no longer exists" };
  if (!canSeeEdit(user, c.version.edit) || (!user.isTeam && c.internal)) return NO_ACCESS;
  await db.editComment.update({ where: { id: commentId }, data: { resolved, resolvedById: resolved ? user.id : null } });
  revalidate(c.version.edit.clientId);
  return { ok: true };
}

export async function deleteComment(commentId: string): Promise<ActionResult> {
  const user = await requireUser();
  const c = await db.editComment.findUnique({ where: { id: commentId }, include: { version: { include: { edit: true } } } });
  if (!c) return { ok: true };
  if (c.userId && c.userId !== user.id) return { ok: false, error: "You can only delete your own comments" };
  await db.editComment.delete({ where: { id: commentId } });
  revalidate(c.version.edit.clientId);
  return { ok: true };
}
