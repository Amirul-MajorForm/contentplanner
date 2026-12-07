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
  sharedWithClient: boolean;
  updatedAt: Date;
};

/**
 * Edits with at least one finished upload, newest activity first.
 * `forClient`: only shared edits, counting only comments the client can see.
 */
export async function listEdits(clientId: string, ideaId?: string, forClient = false): Promise<EditCard[]> {
  const edits = await db.edit.findMany({
    where: { clientId, ...(ideaId ? { ideaId } : {}), ...(forClient ? { sharedWithClient: true } : {}), versions: { some: { uploaded: true } } },
    orderBy: { updatedAt: "desc" },
    include: {
      idea: { select: { id: true, title: true, sharedWithClient: true } },
      versions: {
        where: { uploaded: true },
        orderBy: { number: "desc" },
        select: {
          id: true,
          number: true,
          thumbKey: true,
          durationSec: true,
          _count: { select: { comments: { where: { resolved: false, parentId: null, ...(forClient ? { internal: false } : {}) } } } },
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
        // A client only sees the idea link if that idea is shared with them too.
        idea: e.idea && (!forClient || e.idea.sharedWithClient) ? { id: e.idea.id, title: e.idea.title } : null,
        version: latest.number,
        versions: e.versions.length,
        thumbUrl: latest.thumbKey ? await viewUrl(latest.thumbKey) : null,
        durationSec: latest.durationSec,
        openComments: latest._count.comments,
        approvedVersion: e.versions.find((v) => v.id === e.approvedVersionId)?.number ?? null,
        sharedWithClient: e.sharedWithClient,
        updatedAt: e.updatedAt,
      };
    }),
  );
}

export async function getEditForReview(editId: string, versionNumber?: number, forClient = false) {
  const edit = await db.edit.findUnique({
    where: { id: editId },
    include: {
      idea: {
        select: {
          id: true, title: true, sharedWithClient: true, stage: true, format: true, platforms: true,
          hook: true, keyMessage: true, cta: true, postDate: true, shootDate: true, shootLocation: true,
          shots: { orderBy: { position: "asc" }, select: { id: true, title: true, shotType: true, done: true } },
        },
      },
      approvedBy: { select: { name: true } },
      versions: {
        where: { uploaded: true },
        orderBy: { number: "desc" },
        include: {
          uploadedBy: { select: { name: true } },
          _count: { select: { comments: { where: { parentId: null, ...(forClient ? { internal: false } : {}) } } } },
        },
      },
    },
  });
  if (!edit || edit.versions.length === 0 || (forClient && !edit.sharedWithClient)) return null;
  const v = edit.versions.find((x) => x.number === versionNumber) ?? edit.versions[0];
  const comments = await db.editComment.findMany({
    where: { versionId: v.id, ...(forClient ? { internal: false } : {}) },
    orderBy: [{ createdAt: "asc" }],
    include: { user: { select: { id: true, name: true, avatarColor: true, avatarIcon: true } }, resolvedBy: { select: { name: true } } },
  });
  return {
    id: edit.id,
    clientId: edit.clientId,
    title: edit.title,
    status: edit.status,
    idea: edit.idea && (!forClient || edit.idea.sharedWithClient) ? { id: edit.idea.id, title: edit.idea.title } : null,
    sharedWithClient: edit.sharedWithClient,
    overview: {
      idea:
        edit.idea && (!forClient || edit.idea.sharedWithClient)
          ? {
              id: edit.idea.id,
              title: edit.idea.title,
              stage: edit.idea.stage,
              format: edit.idea.format,
              platforms: edit.idea.platforms,
              hook: edit.idea.hook,
              keyMessage: edit.idea.keyMessage,
              cta: edit.idea.cta,
              postDate: edit.idea.postDate,
              shootDate: edit.idea.shootDate,
              shootLocation: edit.idea.shootLocation,
              shots: edit.idea.shots,
            }
          : null,
      finalDriveUrl: edit.finalDriveUrl,
      caption: edit.caption,
      script: edit.script,
    },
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
      internal: c.internal,
      resolved: c.resolved,
      resolvedBy: c.resolvedBy?.name ?? null,
      createdAt: c.createdAt,
      user: c.user,
    })),
  };
}
export type ReviewData = NonNullable<Awaited<ReturnType<typeof getEditForReview>>>;
