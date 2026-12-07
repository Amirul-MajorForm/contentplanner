import "server-only";
import type { EditStatus } from "@prisma/client";
import { db } from "./db";
import { sameOriginUrl, viewUrl } from "./storage";
import type { Shape } from "./shapes";


export type EditCard = {
  id: string;
  title: string;
  status: EditStatus;
  idea: { id: string; title: string } | null;
  version: number;
  versions: number;
  thumbUrl: string | null;
  durationSec: number | null;
  openComments: number;
  approvedVersion: number | null;
  updatedAt: Date;
};

/** Edits with at least one finished upload, newest activity first. */
export async function listEdits(clientId: string, ideaId?: string): Promise<EditCard[]> {
  const edits = await db.edit.findMany({
    where: { clientId, ...(ideaId ? { ideaId } : {}), versions: { some: { uploaded: true } } },
    orderBy: { updatedAt: "desc" },
    include: {
      idea: { select: { id: true, title: true } },
      versions: {
        where: { uploaded: true },
        orderBy: { number: "desc" },
        select: {
          id: true,
          number: true,
          thumbKey: true,
          durationSec: true,
          _count: { select: { comments: { where: { resolved: false, parentId: null } } } },
        },
      },
    },
  });
  return Promise.all(
    edits.map(async (e) => {
      const latest = e.versions[0];
      return {
        id: e.id,
        title: e.title,
        status: e.status,
        idea: e.idea,
        version: latest.number,
        versions: e.versions.length,
        thumbUrl: latest.thumbKey ? await viewUrl(latest.thumbKey) : null,
        durationSec: latest.durationSec,
        openComments: latest._count.comments,
        approvedVersion: e.versions.find((v) => v.id === e.approvedVersionId)?.number ?? null,
        updatedAt: e.updatedAt,
      };
    }),
  );
}

export async function getEditForReview(editId: string, versionNumber?: number) {
  const edit = await db.edit.findUnique({
    where: { id: editId },
    include: {
      idea: { select: { id: true, title: true } },
      approvedBy: { select: { name: true } },
      versions: {
        where: { uploaded: true },
        orderBy: { number: "desc" },
        include: {
          uploadedBy: { select: { name: true } },
          _count: { select: { comments: { where: { parentId: null } } } },
        },
      },
    },
  });
  if (!edit || edit.versions.length === 0) return null;
  const v = edit.versions.find((x) => x.number === versionNumber) ?? edit.versions[0];
  const comments = await db.editComment.findMany({
    where: { versionId: v.id },
    orderBy: [{ createdAt: "asc" }],
    include: { user: { select: { id: true, name: true } }, resolvedBy: { select: { name: true } } },
  });
  return {
    id: edit.id,
    clientId: edit.clientId,
    title: edit.title,
    status: edit.status,
    idea: edit.idea,
    approvedVersionId: edit.approvedVersionId,
    approvedAt: edit.approvedAt,
    approvedBy: edit.approvedBy?.name ?? null,
    versions: edit.versions.map((x) => ({
      id: x.id,
      number: x.number,
      fileName: x.fileName,
      createdAt: x.createdAt,
      by: x.uploadedBy?.name ?? null,
      comments: x._count.comments,
    })),
    version: {
      id: v.id,
      number: v.number,
      fileName: v.fileName,
      sizeBytes: Number(v.sizeBytes),
      durationSec: v.durationSec,
      width: v.width,
      height: v.height,
      url: await viewUrl(v.storageKey),
      thumbUrl: v.thumbKey ? await viewUrl(v.thumbKey) : null,
      thumbTimeSec: v.thumbTimeSec,
      frameUrl: sameOriginUrl(v.storageKey),
    },
    comments: comments.map((c) => ({
      id: c.id,
      parentId: c.parentId,
      body: c.body,
      timeSec: c.timeSec,
      annotation: Array.isArray(c.annotation) ? (c.annotation as Shape[]) : null,
      resolved: c.resolved,
      resolvedBy: c.resolvedBy?.name ?? null,
      createdAt: c.createdAt,
      user: c.user,
    })),
  };
}
export type ReviewData = NonNullable<Awaited<ReturnType<typeof getEditForReview>>>;
