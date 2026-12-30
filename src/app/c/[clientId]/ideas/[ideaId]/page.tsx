import { shotHistory } from "@/lib/ideas";
import { ideaFormats } from "@/lib/constants";
import { aiEnabled } from "@/lib/ai";
import type { Critique } from "@/lib/mcif";
import type { IdeaBrief } from "@/app/actions";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getIdea, listTeam, mentionPeople } from "@/lib/ideas";
import { db } from "@/lib/db";
import { listEdits } from "@/lib/edits";
import { storageMode } from "@/lib/storage";
import { IdeaDetailView, type DetailIdea } from "@/components/IdeaDetailView";

export async function generateMetadata({ params }: { params: Promise<{ ideaId: string }> }) {
  const { ideaId } = await params;
  const user = await requireUser();
  const idea = await getIdea(ideaId, !user.isTeam);
  return { title: idea && (user.isTeam || idea.sharedWithClient) ? idea.title : "Idea" };
}

export default async function IdeaPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string; ideaId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requireUser();
  const { clientId, ideaId } = await params;
  const sp = await searchParams;
  const forClient = !user.isTeam;
  const [idea, team, edits] = await Promise.all([getIdea(ideaId, forClient), listTeam(), listEdits(clientId, ideaId, forClient)]);
  if (!idea || idea.clientId !== clientId || (forClient && !idea.sharedWithClient)) notFound();

  const detail: DetailIdea = {
    id: idea.id,
    clientId: idea.clientId,
    title: idea.title,
    format: idea.format,
    formats: ideaFormats(idea),
    platforms: idea.platforms,
    stage: idea.stage,
    ownerId: idea.ownerId,
    ownerName: idea.owner?.name ?? null,
    hook: idea.hook,
    keyMessage: idea.keyMessage,
    cta: idea.cta,
    notes: idea.notes,
    shootDate: idea.shootDate?.toISOString() ?? null,
    shootLocation: idea.shootLocation,
    driveUrl: idea.driveUrl,
    driveNote: idea.driveNote,
    postDate: idea.postDate?.toISOString() ?? null,
    refs: idea.refs.map((r) => ({ id: r.id, url: r.url, label: r.label })),
    shotCount: idea._count.shots,
    shots: idea.shots,
    requestType: idea.requestType,
    aspect: idea.aspect,
    dueDate: idea.dueDate?.toISOString() ?? null,
    brief: idea.brief as IdeaBrief | null,
    fromClient: idea.fromClient,
    tags: idea.tags,
    premise: idea.premise,
    shotHistory: user.isTeam ? await shotHistory(idea.id) : {},
    critique: user.isTeam ? (idea.critique as Critique | null) : null,
    critiquedAt: user.isTeam ? (idea.critiquedAt?.toISOString() ?? null) : null,
    aiOn: aiEnabled(),
    cutCount: edits.length,
    edits,
    storageOn: storageMode() !== "off",
    sharedWithClient: idea.sharedWithClient,
    clientDecision: idea.clientDecision,
    clientDecidedAt: idea.clientDecidedAt?.toISOString() ?? null,
    clientDecidedBy: idea.clientDecidedBy?.name ?? null,
    carousels: user.isTeam
      ? (await db.carousel.findMany({ where: { ideaId: idea.id }, orderBy: { updatedAt: "desc" }, select: { id: true, title: true, slides: true } })).map((c) => ({
          id: c.id,
          title: c.title,
          count: Array.isArray(c.slides) ? c.slides.length : 0,
        }))
      : [],
    comments: idea.comments.map((c) => ({
      id: c.id,
      parentId: c.parentId,
      body: c.body,
      internal: c.internal,
      createdAt: c.createdAt.toISOString(),
      user: { id: c.user.id, name: c.user.name, avatarColor: c.user.avatarColor, avatarIcon: c.user.avatarIcon, isClient: c.user.role === "client" },
    })),
  };
  const tab = sp.tab === "shots" || sp.tab === "cuts" ? sp.tab : "brief";
  return <IdeaDetailView idea={detail} team={team} people={await mentionPeople(idea.clientId)} initialTab={tab} viewer={{ id: user.id, isTeam: user.isTeam }} />;
}
