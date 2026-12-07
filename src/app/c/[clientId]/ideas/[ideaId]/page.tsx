import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getIdea, listTeam } from "@/lib/ideas";
import { listEdits } from "@/lib/edits";
import { storageMode } from "@/lib/storage";
import { IdeaDetailView, type DetailIdea } from "@/components/IdeaDetailView";

export async function generateMetadata({ params }: { params: Promise<{ ideaId: string }> }) {
  const { ideaId } = await params;
  const idea = await getIdea(ideaId);
  return { title: idea?.title ?? "Idea" };
}

export default async function IdeaPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string; ideaId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const { clientId, ideaId } = await params;
  const sp = await searchParams;
  const [idea, team, edits] = await Promise.all([getIdea(ideaId), listTeam(), listEdits(clientId, ideaId)]);
  if (!idea || idea.clientId !== clientId) notFound();

  const detail: DetailIdea = {
    id: idea.id,
    clientId: idea.clientId,
    title: idea.title,
    format: idea.format,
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
    postDate: idea.postDate?.toISOString() ?? null,
    refs: idea.refs.map((r) => ({ id: r.id, url: r.url, label: r.label })),
    shotCount: idea._count.shots,
    shots: idea.shots,
    premise: idea.premise,
    cutCount: edits.length,
    edits,
    storageOn: storageMode() !== "off",
  };
  const tab = sp.tab === "shots" || sp.tab === "cuts" ? sp.tab : "brief";
  return <IdeaDetailView idea={detail} team={team} initialTab={tab} />;
}
