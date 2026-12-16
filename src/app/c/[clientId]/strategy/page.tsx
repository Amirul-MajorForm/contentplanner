import { notFound } from "next/navigation";
import { requireTeamPage } from "@/lib/auth";
import { db } from "@/lib/db";
import { aiEnabled } from "@/lib/ai";
import { answersOf, getStrategy, stageProgress } from "@/lib/strategy";
import { SECTIONS, type Audience, type Pillars, type Positioning, type SectionId, type SocialDigest } from "@/lib/mcif";
import { StrategyView } from "@/components/strategy/StrategyView";

export const metadata = { title: "Strategy" };

export default async function StrategyPage({
  params,
  searchParams,
}: {
  params: Promise<{ clientId: string }>;
  searchParams: Promise<{ s?: string }>;
}) {
  await requireTeamPage();
  const { clientId } = await params;
  const { s: sec } = await searchParams;
  const client = await db.client.findUnique({ where: { id: clientId }, select: { name: true } });
  if (!client) notFound();
  const s = await getStrategy(clientId);
  const [progress, versions] = await Promise.all([
    stageProgress(s),
    db.strategyVersion.findMany({
      where: { strategyId: s.id },
      orderBy: { version: "desc" },
      take: 20,
      select: { version: true, label: true, createdAt: true, createdBy: { select: { name: true } } },
    }),
  ]);
  const section = (SECTIONS.find((x) => x.id === sec)?.id ?? "discovery") as SectionId;

  return (
    <StrategyView
      clientId={clientId}
      clientName={client.name}
      section={section}
      aiOn={aiEnabled()}
      progress={progress}
      versions={versions.map((v) => ({ version: v.version, label: v.label, createdAt: v.createdAt, by: v.createdBy?.name ?? null }))}
      strategy={{
        version: s.version,
        answers: answersOf(s),
        audience: s.audience as Audience | null,
        audienceApprovedAt: s.audienceApprovedAt,
        positioning: s.positioning as Positioning | null,
        positioningChoice: s.positioningChoice,
        positioningApprovedAt: s.positioningApprovedAt,
        pillars: s.pillars as Pillars | null,
        pillarsApprovedAt: s.pillarsApprovedAt,
        funLevel: s.funLevel,
        platforms: s.platforms,
      }}
      socials={s.socials.map((x) => ({
        id: x.id,
        platform: x.platform,
        handle: x.handle,
        fileName: x.fileName,
        digest: x.digest as SocialDigest | null,
        createdAt: x.createdAt,
        analysingAt: x.analysingAt,
        analysisError: x.analysisError,
      }))}
      evidence={s.evidence.map((e) => ({
        id: e.id,
        code: e.code,
        statement: e.statement,
        classification: e.classification,
        source: e.source,
        confidence: e.confidence,
        validation: e.validation,
        questionId: e.questionId,
      }))}
    />
  );
}
