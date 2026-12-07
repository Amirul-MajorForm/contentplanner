import { notFound } from "next/navigation";
import { requireTeamPage } from "@/lib/auth";
import { db } from "@/lib/db";
import { aiEnabled } from "@/lib/ai";
import { getStrategy, stageProgress } from "@/lib/strategy";
import type { Craft, Critique, Positioning } from "@/lib/mcif";
import { PremiseBoard } from "@/components/strategy/PremiseBoard";

export const metadata = { title: "Premises" };

export default async function PremisesPage({ params }: { params: Promise<{ clientId: string }> }) {
  await requireTeamPage();
  const { clientId } = await params;
  const client = await db.client.findUnique({ where: { id: clientId }, select: { name: true } });
  if (!client) notFound();
  const s = await getStrategy(clientId);
  const [progress, premises] = await Promise.all([
    stageProgress(s),
    db.premise.findMany({
      where: { strategyId: s.id },
      orderBy: [{ score: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      include: { idea: { select: { id: true, stage: true } } },
    }),
  ]);
  const pos = s.positioning as Positioning | null;
  const positioningName =
    s.positioningApprovedAt && pos && s.positioningChoice != null ? pos.alternatives[s.positioningChoice]?.name : null;

  return (
    <PremiseBoard
      clientId={clientId}
      clientName={client.name}
      aiOn={aiEnabled()}
      progress={progress}
      ready={Boolean(s.pillarsApprovedAt)}
      basis={{ positioning: positioningName ?? null, version: s.version }}
      lookup={Object.fromEntries(s.evidence.map((e) => [e.code, e.statement]))}
      premises={premises.map((p) => ({
        id: p.id,
        status: p.status,
        title: p.title,
        premise: p.premise,
        pillar: p.pillar,
        objective: p.objective,
        mechanism: p.mechanism,
        structure: p.structure,
        format: p.format,
        audiencePayoff: p.audiencePayoff,
        whyClient: p.whyClient,
        evidenceCodes: p.evidenceCodes,
        craft: p.craft as Craft | null,
        critique: p.critique as Critique | null,
        score: p.score,
        revisions: Array.isArray(p.history) ? p.history.length : 0,
        strategyVersion: p.strategyVersion,
        idea: p.idea,
      }))}
    />
  );
}
