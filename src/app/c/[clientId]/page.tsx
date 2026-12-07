import type { Format, Stage } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { listIdeas } from "@/lib/ideas";
import { IdeasView } from "@/components/IdeasView";
import { ClientIdeasView } from "@/components/ClientIdeasView";

const STAGES: Stage[] = ["idea", "shortlist", "confirmed", "posted", "archived"];
const FORMATS: Format[] = ["reel", "tiktok", "carousel", "static"];

export default async function IdeasPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const user = await requireUser();
  const { clientId } = await params;
  const sp = await searchParams;
  if (!user.isTeam) {
    const [client, ideas] = await Promise.all([db.client.findUnique({ where: { id: clientId }, select: { name: true } }), listIdeas(clientId, true)]);
    return <ClientIdeasView clientId={clientId} clientName={client?.name ?? ""} ideas={ideas} />;
  }
  const ideas = await listIdeas(clientId);
  const stage = STAGES.includes(sp.stage as Stage) ? (sp.stage as Stage) : "idea";
  const format = FORMATS.includes(sp.format as Format) ? (sp.format as Format) : "all";
  return <IdeasView ideas={ideas} initialStage={stage} initialFormat={format} initialQuery={sp.q ?? ""} />;
}
