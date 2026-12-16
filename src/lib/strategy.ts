import "server-only";
import { Prisma, type Evidence, type Strategy } from "@prisma/client";
import { brandContext } from "./brand";
import { db } from "./db";
import {
  approvedPillars,
  PLATFORMS,
  QUESTIONS,
  RETIRED_QUESTIONS,
  type SocialDigest,
  type Answers,
  type Audience,
  type Pillars,
  type Positioning,
} from "./mcif";

export async function getStrategy(clientId: string) {
  return db.strategy.upsert({
    where: { clientId },
    create: { clientId },
    update: {},
    include: {
      evidence: { orderBy: { code: "asc" } },
      socials: { orderBy: { createdAt: "asc" }, select: SOCIAL_SELECT },
      client: { select: { brandKit: { select: { colors: true, fonts: true, voice: true, imagery: true, notes: true } } } },
    },
  });
}

/** Everything about an uploaded social analysis except the raw export, which can be large. */
export const SOCIAL_SELECT = {
  id: true,
  platform: true,
  handle: true,
  analysingAt: true,
  analysisError: true,
  fileName: true,
  digest: true,
  digestedAt: true,
  createdAt: true,
} as const;
type SocialRow = { platform: string; handle: string | null; digest: Prisma.JsonValue };

export type StrategyFull = Awaited<ReturnType<typeof getStrategy>>;

export const answersOf = (s: Pick<Strategy, "answers">) => (s.answers ?? {}) as Answers;
export const answeredCount = (a: Answers) => QUESTIONS.filter((q) => a[q.id]?.text?.trim()).length;

/** Plain-text brief of everything known and approved, for the model. */
export function buildContext(
  clientName: string,
  s: Strategy & { evidence: Evidence[]; socials?: SocialRow[]; client?: { brandKit: Parameters<typeof brandContext>[0] } },
  upTo: "discovery" | "audience" | "positioning" | "pillars",
) {
  const out: string[] = [`Client: ${clientName}`];
  const answers = answersOf(s);

  out.push("\n## Discovery interview (verbatim answers)");
  for (const q of QUESTIONS) {
    const a = answers[q.id];
    if (!a?.text?.trim()) continue;
    out.push(`\nQ${q.id} ${q.key}: ${q.q}\nA: ${a.text.trim()}`);
    for (const f of a.followUps ?? []) if (f.a?.trim()) out.push(`Follow-up: ${f.q}\nA: ${f.a.trim()}`);
  }
  for (const [id, q] of Object.entries(RETIRED_QUESTIONS)) {
    const a = answers[id];
    if (!a?.text?.trim()) continue;
    out.push(`\nEarlier question, ${q.key}: ${q.q}\nA: ${a.text.trim()}`);
    for (const f of a.followUps ?? []) if (f.a?.trim()) out.push(`Follow-up: ${f.q}\nA: ${f.a.trim()}`);
  }
  const skipped = QUESTIONS.filter((q) => !answers[q.id]?.text?.trim()).map((q) => q.key);
  if (skipped.length) out.push(`\nNot yet answered: ${skipped.join(", ")}`);

  out.push("\n## Evidence bank");
  const ev = s.evidence.filter((e) => e.validation !== "rejected");
  if (!ev.length) out.push("(empty)");
  for (const e of ev) {
    out.push(
      `E${e.code} [${e.classification}, ${e.confidence} confidence, ${e.validation}] ${e.statement}${e.source ? ` (source: ${e.source})` : ""}`,
    );
  }

  const socials = (s.socials ?? []).filter((x) => x.digest);
  if (socials.length) {
    out.push("\n## Social media analysis (from MajorSignal exports of the client's own accounts)");
    out.push("Build on what already works, avoid what doesn't, and aim at the opportunity areas. These are observed results, so they outrank opinions in the interview where they disagree.");
    for (const x of socials) {
      const d = x.digest as SocialDigest;
      out.push(`\n### ${x.platform === "tiktok" ? "TikTok" : "Instagram"}${x.handle ? ` @${x.handle}` : ""}`);
      out.push(`Account: ${d.account}\nSummary: ${d.summary}\nVoice today: ${d.voice}`);
      if (d.hooksAndCopy) out.push(`Hooks and copy: ${d.hooksAndCopy}`);
      if (d.whitespace) out.push(`Open positioning space: ${d.whitespace}`);
      if (d.working.length) out.push("Working:\n" + d.working.map((w) => `- ${w.finding} (${w.proof})`).join("\n"));
      if (d.notWorking.length) out.push("Not working:\n" + d.notWorking.map((w) => `- ${w.finding} (${w.proof})`).join("\n"));
      if (d.audienceSignals.length) out.push("Audience signals:\n" + d.audienceSignals.map((a) => `- ${a}`).join("\n"));
      if (d.opportunities.length)
        out.push("Opportunity areas:\n" + d.opportunities.map((o) => `- [${o.priority}] ${o.area}: ${o.why} Proof: ${o.proof} Formats: ${o.formats}`).join("\n"));
    }
  }

  const brand = brandContext(s.client?.brandKit);
  if (brand) out.push(brand);

  if (upTo === "discovery") return out.join("\n");

  if (s.audience && s.audienceApprovedAt) {
    out.push("\n## Approved audience understanding");
    out.push(JSON.stringify(s.audience as Audience, null, 1));
  }
  if (upTo === "audience") return out.join("\n");

  const pos = s.positioning as Positioning | null;
  if (pos && s.positioningApprovedAt && s.positioningChoice != null) {
    out.push("\n## Approved positioning");
    out.push(JSON.stringify(pos.alternatives[s.positioningChoice], null, 1));
  }
  const chosen = PLATFORMS.filter((x) => s.platforms.includes(x.id));
  if (chosen.length) {
    out.push("\n## Platforms the team chose");
    for (const x of chosen) out.push(`- ${x.brief}`);
  }
  if (upTo === "positioning") return out.join("\n");

  if (s.pillars && s.pillarsApprovedAt) {
    out.push("\n## Approved content pillars, objectives, series ideas (in \"franchises\") and voice");
    out.push(JSON.stringify(approvedPillars(s.pillars as Pillars), null, 1));
  }
  return out.join("\n");
}

/** Which of the 8 MCIF stages are done, for the progress rail. */
export async function stageProgress(s: Strategy) {
  const [premises, crafted, scored] = await Promise.all([
    db.premise.count({ where: { strategyId: s.id } }),
    db.premise.count({ where: { strategyId: s.id, craft: { not: Prisma.DbNull } } }),
    db.premise.count({ where: { strategyId: s.id, score: { not: null } } }),
  ]);
  const answered = answeredCount(answersOf(s));
  return [
    answered >= 7 || Boolean(s.audienceApprovedAt),
    Boolean(s.audienceApprovedAt),
    Boolean(s.positioningApprovedAt),
    Boolean(s.pillarsApprovedAt),
    premises > 0,
    crafted > 0,
    scored > 0,
    false,
  ];
}
