import type { Format, Stage } from "@prisma/client";
import { requireUser } from "@/lib/auth";
import { listIdeas } from "@/lib/ideas";
import { IdeasView } from "@/components/IdeasView";

const STAGES: Stage[] = ["idea", "shortlist", "confirmed", "posted", "archived"];
const FORMATS: Format[] = ["reel", "tiktok", "carousel", "static"];

export default async function IdeasPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireUser();
  const { clientId } = await params;
  const sp = await searchParams;
  const ideas = await listIdeas(clientId);
  const stage = STAGES.includes(sp.stage as Stage) ? (sp.stage as Stage) : "idea";
  const format = FORMATS.includes(sp.format as Format) ? (sp.format as Format) : "all";
  return <IdeasView ideas={ideas} initialStage={stage} initialFormat={format} initialQuery={sp.q ?? ""} />;
}
