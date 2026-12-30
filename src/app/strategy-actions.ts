"use server";

import { revalidatePath } from "next/cache";
import { toIdeaFormat } from "@/lib/constants";
import { after } from "next/server";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireTeam } from "@/lib/auth";
import { AiError, aiEnabled, generate } from "@/lib/ai";
import { answeredCount, answersOf, buildContext, getStrategy } from "@/lib/strategy";
import { compactExport, detectAccount } from "@/lib/social";
import {
  AudienceZ,
  CRITERIA,
  CONFIDENCES,
  CraftZ,
  CritiqueZ,
  EVIDENCE_CLASSES,
  FollowUpZ,
  GATES,
  MIN_ANSWERS,
  PASS_SCORE,
  ARCHITECT_MODULE,
  FranchiseZ,
  clampFun,
  PLATFORMS,
  platformName,
  PillarItemZ,
  PillarsZ,
  PositioningZ,
  PremiseItemOutZ,
  PremisesZ,
  QUESTIONS,
  SocialDigestZ,
  SOCIAL_PLATFORMS,
  VALIDATIONS,
  type Answers,
  type Critique,
  type Craft,
  type FranchiseItem,
  type PillarItem,
  type Pillars,
  type Positioning,
  pendingReview,
} from "@/lib/mcif";
import type { ActionResult } from "./actions";

const revalidate = (clientId: string) => revalidatePath(`/c/${clientId}`, "layout");
const json = (v: unknown) => v as Prisma.InputJsonValue;

async function run<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AiError) return { ok: false, error: e.message };
    console.error(e);
    return { ok: false, error: "Something went wrong. Try again." };
  }
}

async function load(clientId: string) {
  const client = await db.client.findUnique({ where: { id: clientId }, select: { name: true } });
  if (!client) throw new AiError("That client no longer exists.");
  return { clientName: client.name, s: await getStrategy(clientId) };
}

const notesLine = (notes?: string) =>
  notes?.trim() ? `\n\nDirection from the agency team for this pass:\n<team_notes>${notes.trim()}</team_notes>` : "";

// ==========================================================================
// Discover
// ==========================================================================

const ClsZ = z.enum(EVIDENCE_CLASSES);

export async function saveAnswer(clientId: string, qid: number, text: string, cls?: string): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const q = QUESTIONS.find((x) => x.id === qid);
    if (!q) return { ok: false, error: "Unknown question" };
    const c = cls ? ClsZ.safeParse(cls) : null;
    const body = text.trim().slice(0, 8000);
    const s = await getStrategy(clientId);
    const answers: Answers = { ...answersOf(s) };
    const prev = answers[qid];
    answers[qid] = { ...prev, text: body, cls: c?.success ? c.data : prev?.cls };
    if (!body && !(prev?.followUps?.length)) delete answers[qid];

    await db.$transaction(async (tx) => {
      await tx.strategy.update({ where: { id: s.id }, data: { answers: json(answers) } });
      const existing = await tx.evidence.findFirst({ where: { strategyId: s.id, questionId: qid } });
      if (!body) {
        if (existing) await tx.evidence.delete({ where: { id: existing.id } });
        return;
      }
      const data = {
        statement: body,
        classification: answers[qid].cls ?? "reported",
        source: `Discovery Q${q.n}: ${q.key}`,
      };
      if (existing) await tx.evidence.update({ where: { id: existing.id }, data });
      else {
        const max = await tx.evidence.aggregate({ where: { strategyId: s.id }, _max: { code: true } });
        await tx.evidence.create({ data: { ...data, strategyId: s.id, questionId: qid, code: (max._max.code ?? 0) + 1 } });
      }
    });
    revalidate(clientId);
    return { ok: true };
  });
}

export async function askFollowUp(clientId: string, qid: number): Promise<ActionResult<{ question: string | null }>> {
  return run<{ question: string | null }>(async () => {
    await requireTeam();
    const q = QUESTIONS.find((x) => x.id === qid);
    if (!q) return { ok: false, error: "Unknown question" };
    const { clientName, s } = await load(clientId);
    const answers = answersOf(s);
    if (!answers[qid]?.text?.trim()) return { ok: false, error: "Answer the question first" };
    const out = await generate({
      module:
        "Module: Discovery interviewer. You ask adaptive follow-ups during the 10-question discovery interview. Probe for specifics: an example, what happened next, why it mattered, what someone else would have done, how the customer reacted, what evidence can be shown. Only ask when it resolves real uncertainty or turns a claim into an observable brand truth.",
      context: buildContext(clientName, s, "discovery"),
      task: `Look at the answer to Q${qid} (${q.key}) and any follow-ups already asked. If the answer is vague, generic or an unsupported claim, write ONE short, conversational follow-up question (under 30 words) that would get a concrete example or evidence. If it is already specific enough, set needed to false.`,
      schema: FollowUpZ,
      effort: "low",
      maxTokens: 4000,
    });
    if (!out.needed || !out.question.trim()) return { ok: true, data: { question: null } };
    const fresh = answersOf(await getStrategy(clientId));
    fresh[qid] = { ...fresh[qid], followUps: [...(fresh[qid]?.followUps ?? []), { q: out.question.trim(), a: "" }] };
    await db.strategy.update({ where: { id: s.id }, data: { answers: json(fresh) } });
    revalidate(clientId);
    return { ok: true, data: { question: out.question.trim() } };
  });
}

export async function saveFollowUp(clientId: string, qid: number, idx: number, answer: string | null): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const s = await getStrategy(clientId);
    const answers = answersOf(s);
    const list = [...(answers[qid]?.followUps ?? [])];
    if (!list[idx]) return { ok: false, error: "That follow-up no longer exists" };
    if (answer === null) list.splice(idx, 1);
    else list[idx] = { ...list[idx], a: answer.trim().slice(0, 4000) };
    answers[qid] = { ...answers[qid], followUps: list };
    await db.strategy.update({ where: { id: s.id }, data: { answers: json(answers) } });
    revalidate(clientId);
    return { ok: true };
  });
}

// ==========================================================================
// Evidence bank
// ==========================================================================

const EvidenceInZ = z.object({
  statement: z.string().trim().min(1, "Write the evidence").max(4000),
  classification: ClsZ,
  confidence: z.enum(CONFIDENCES),
  source: z.string().trim().max(500).optional(),
});

export async function addEvidence(clientId: string, input: z.input<typeof EvidenceInZ>): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const p = EvidenceInZ.safeParse(input);
    if (!p.success) return { ok: false, error: p.error.issues[0]?.message ?? "Check the form" };
    const s = await getStrategy(clientId);
    const max = await db.evidence.aggregate({ where: { strategyId: s.id }, _max: { code: true } });
    await db.evidence.create({
      data: { ...p.data, source: p.data.source || null, strategyId: s.id, code: (max._max.code ?? 0) + 1 },
    });
    revalidate(clientId);
    return { ok: true };
  });
}

const EvidenceFieldZ = z.discriminatedUnion("field", [
  z.object({ field: z.literal("classification"), value: ClsZ }),
  z.object({ field: z.literal("confidence"), value: z.enum(CONFIDENCES) }),
  z.object({ field: z.literal("validation"), value: z.enum(VALIDATIONS) }),
]);

export async function updateEvidence(id: string, field: string, value: string): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const p = EvidenceFieldZ.safeParse({ field, value });
    if (!p.success) return { ok: false, error: "Unknown value" };
    const e = await db.evidence.update({
      where: { id },
      data: { [p.data.field]: p.data.value },
      select: { strategy: { select: { clientId: true } } },
    });
    revalidate(e.strategy.clientId);
    return { ok: true };
  });
}

export async function deleteEvidence(id: string): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const e = await db.evidence.findUnique({ where: { id }, include: { strategy: true } });
    if (!e) return { ok: true };
    if (e.questionId) return { ok: false, error: "This comes from a discovery answer. Edit the answer instead." };
    await db.evidence.delete({ where: { id } });
    revalidate(e.strategy.clientId);
    return { ok: true };
  });
}

// ==========================================================================
// Understand / Position / Architect
// ==========================================================================

export async function generateAudience(clientId: string, notes?: string): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const { clientName, s } = await load(clientId);
    if (answeredCount(answersOf(s)) < MIN_ANSWERS)
      return { ok: false, error: `Answer at least ${MIN_ANSWERS} discovery questions first` };
    const out = await generate({
      module:
        "Module: Understand (consumer and cultural intelligence). Analyse audience segments by commercial relevance, evidence strength and need, not demographics alone. Identify category entry points: concrete situations that trigger consideration of the category. Label every insight observed, reported, inferred or unvalidated. Do not invent consumer research; where the material is thin, say so in gaps.",
      context: buildContext(clientName, s, "discovery"),
      task: `Build the audience understanding: 2 to 4 segments (mark the primary ones), 4 to 8 category entry points, 4 to 8 consumer insights with their evidence codes, and the gaps worth validating with the client.${notesLine(notes)}`,
      schema: AudienceZ,
      effort: "medium",
    });
    await db.strategy.update({ where: { id: s.id }, data: { audience: json(out), audienceApprovedAt: null } });
    revalidate(clientId);
    return { ok: true };
  });
}

export async function generatePositioning(clientId: string, notes?: string): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const { clientName, s } = await load(clientId);
    if (!s.audienceApprovedAt) return { ok: false, error: "Approve the audience first" };
    const out = await generate({
      module:
        "Module: Position (strategic communications). Generate distinct positioning territories by synthesising brand truth, consumer tension and competitive opportunity. Compare meaningfulness, credibility, distinctiveness, commercial relevance, likely audience perception and risks. Use warmth and competence as complementary trust dimensions. Each alternative must state honestly what it gives up. Recommend one with reasons, and give the strongest counterargument against your recommendation.",
      context: buildContext(clientName, s, "audience"),
      task: `Write 2 or 3 genuinely different positioning alternatives, each fully specified, then recommend one.${notesLine(notes)}`,
      schema: PositioningZ,
      effort: "high",
    });
    if (out.alternatives.length < 2) throw new AiError("Claude returned fewer than two alternatives. Try again.");
    out.recommended = Math.min(Math.max(0, out.recommended), out.alternatives.length - 1);
    await db.strategy.update({
      where: { id: s.id },
      data: { positioning: json(out), positioningChoice: out.recommended, positioningApprovedAt: null, pillarsApprovedAt: null },
    });
    revalidate(clientId);
    return { ok: true };
  });
}

const socialLine = (s: { socials?: { digest: unknown }[] }) =>
  s.socials?.some((x) => x.digest)
    ? " Use the social media analysis: build on what already works for the account, aim at its opportunity areas (high priority first), and don't repeat what underperforms. Say in the reasoning which finding or opportunity each one builds on."
    : "";

const describeItem = (x: PillarItem | FranchiseItem) => {
  const { status: _s, feedback: _f, previous: _p, ...rest } = x;
  return JSON.stringify(rest);
};
const feedbackOf = (x: PillarItem | FranchiseItem) => (x.feedback?.trim() ? ` Team feedback: "${x.feedback.trim()}"` : "");

/** Platforms the content is planned for. Locked once pillars are approved, because pillars are shaped for them. */
export async function setPlatforms(clientId: string, ids: string[]): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const { s } = await load(clientId);
    if (!s.positioningApprovedAt) return { ok: false, error: "Approve a positioning first" };
    if (s.pillarsApprovedAt) return { ok: false, error: "Reopen the pillars to change platforms" };
    const valid = PLATFORMS.map((x) => x.id).filter((id) => ids.includes(id));
    await db.strategy.update({ where: { id: s.id }, data: { platforms: valid } });
    revalidate(clientId);
    return { ok: true };
  });
}

const platformsLine = (ids: string[]) =>
  ids.length ? `\n\nChosen platforms: ${ids.map(platformName).join(", ")}. Fill platformAngles with exactly one entry for each, in that order.` : "";

/** The fun dial for pillars, premises, the critic and craft. Doesn't reopen anything. */
export async function setFunLevel(clientId: string, level: number): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const { s } = await load(clientId);
    await db.strategy.update({ where: { id: s.id }, data: { funLevel: clampFun(level) } });
    revalidate(clientId);
    return { ok: true };
  });
}

/** Regenerate pillars, objective mix, franchises and voice. Kept pillars and franchises stay as written. */
export async function generatePillars(clientId: string, notes?: string): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const { clientName, s } = await load(clientId);
    if (!s.positioningApprovedAt) return { ok: false, error: "Approve a positioning first" };
    if (s.pillarsApprovedAt) return { ok: false, error: "Reopen the pillars to change them" };
    if (!s.platforms.length) return { ok: false, error: "Choose at least one platform first" };
    const prev = s.pillars as Pillars | null;
    const keptP = prev?.pillars.filter((x) => x.status === "keep") ?? [];
    const keptF = prev?.franchises.filter((x) => x.status === "keep") ?? [];
    const others = [...(prev?.pillars ?? []), ...(prev?.franchises ?? [])].filter((x) => x.status !== "keep");
    const minP = Math.max(0, 3 - keptP.length);
    const maxP = Math.max(minP, 5 - keptP.length);
    const maxF = Math.max(0, 3 - keptF.length);
    const keepNote = keptP.length || keptF.length
      ? `\n\nThe team has kept these. They stay exactly as written, so do not return them; make anything new distinct from them:\n${[...keptP, ...keptF].map((x) => `- ${describeItem(x)}${feedbackOf(x)}`).join("\n")}`
      : "";
    const reviewNote = others.some((x) => x.status === "drop" || x.feedback?.trim())
      ? `\n\nEarlier suggestions the team reviewed. Do not bring back dropped ones; use the feedback:\n${others
          .filter((x) => x.status === "drop" || x.feedback?.trim())
          .map((x) => `- ${x.name} (${x.status === "drop" ? "dropped" : "not decided"}).${feedbackOf(x)}`)
          .join("\n")}`
      : "";
    const out = await generate({
      module: ARCHITECT_MODULE,
      fun: s.funLevel,
      context: buildContext(clientName, s, "positioning"),
      task: `Define ${minP === maxP ? maxP : `${minP} to ${maxP}`} new content pillars mapped to category entry points, the objective mix for the whole set (kept and new), ${maxF ? `up to ${maxF} new series ideas (returned in franchises)` : "no new series ideas (return an empty franchises list)"}, and voice do's and don'ts drawn from the client's real personality. Shape each pillar and series for the chosen platforms.${platformsLine(s.platforms)}${socialLine(s)}${keepNote}${reviewNote}${notesLine(notes)}`,
      schema: PillarsZ,
      effort: "medium",
    });
    const next: Pillars = {
      ...out,
      pillars: [...keptP, ...out.pillars.slice(0, maxP)],
      franchises: [...keptF, ...out.franchises.slice(0, maxF)],
    };
    await db.strategy.update({ where: { id: s.id }, data: { pillars: json(next), pillarsApprovedAt: null } });
    revalidate(clientId);
    return { ok: true };
  });
}

const KindZ = z.enum(["pillar", "franchise"]);
const ReviewZ = z.object({
  status: z.enum(["keep", "drop"]).nullable().optional(),
  feedback: z.string().trim().max(2000).nullable().optional(),
});

async function loadPillars(clientId: string) {
  const { clientName, s } = await load(clientId);
  const pl = s.pillars as Pillars | null;
  if (!pl) throw new AiError("Generate the pillars first");
  if (s.pillarsApprovedAt) throw new AiError("Reopen the pillars to change them");
  return { clientName, s, pl };
}
const listOf = (pl: Pillars, kind: "pillar" | "franchise") => (kind === "pillar" ? pl.pillars : pl.franchises) as (PillarItem | FranchiseItem)[];

/** Keep or drop one pillar or franchise, or save feedback on it. */
export async function reviewPillarItem(clientId: string, kind: string, index: number, patch: z.input<typeof ReviewZ>): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const k = KindZ.parse(kind);
    const r = ReviewZ.safeParse(patch);
    if (!r.success) return { ok: false, error: "Check the feedback" };
    const { s, pl } = await loadPillars(clientId);
    const list = listOf(pl, k);
    if (!list[index]) return { ok: false, error: "That item has changed. Refresh and try again." };
    list[index] = { ...list[index], ...r.data };
    await db.strategy.update({ where: { id: s.id }, data: { pillars: json(pl) } });
    revalidate(clientId);
    return { ok: true };
  });
}

/** Rewrite one pillar or franchise using its feedback, keeping the old version for undo. */
export async function regeneratePillarItem(clientId: string, kind: string, index: number, notes?: string): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const k = KindZ.parse(kind);
    const { clientName, s, pl } = await loadPillars(clientId);
    const list = listOf(pl, k);
    const item = list[index];
    if (!item) return { ok: false, error: "That item has changed. Refresh and try again." };
    const feedback = notes?.trim() || item.feedback?.trim() || "";
    const siblings = list.filter((_, i) => i !== index && list[i].status !== "drop").map((x) => `- ${x.name}`).join("\n") || "(none)";
    const label = k === "pillar" ? "content pillar" : "series idea";
    const out = await generate({
      module: ARCHITECT_MODULE,
      fun: s.funLevel,
      context: buildContext(clientName, s, "positioning"),
      task: `Rewrite this ${label}. Keep what works and fix what the team flagged; it may change substantially if the core is weak. Keep it distinct from the others in the set.${k === "pillar" ? platformsLine(s.platforms) : ""}\n\nCurrent version:\n${describeItem(item)}\n\nOther ${label}s in the set:\n${siblings}${feedback ? `\n\nTeam feedback on this ${label}:\n<team_notes>${feedback}</team_notes>` : ""}`,
      schema: k === "pillar" ? PillarItemZ : FranchiseZ,
      effort: "medium",
    });
    const { status: _s, previous: _p, feedback: _f, ...prevBody } = item;
    list[index] = { ...out, status: null, feedback: null, previous: prevBody } as unknown as PillarItem & FranchiseItem;
    await db.strategy.update({ where: { id: s.id }, data: { pillars: json(pl) } });
    revalidate(clientId);
    return { ok: true };
  });
}

/** Put back the version from before the last single-item regenerate. */
export async function restorePillarItem(clientId: string, kind: string, index: number): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const k = KindZ.parse(kind);
    const { s, pl } = await loadPillars(clientId);
    const list = listOf(pl, k);
    const item = list[index];
    if (!item?.previous) return { ok: false, error: "There's no earlier version to restore" };
    const { status: _s, previous: _p, feedback: _f, ...current } = item;
    list[index] = { ...(item.previous as typeof item), status: null, previous: current };
    await db.strategy.update({ where: { id: s.id }, data: { pillars: json(pl) } });
    revalidate(clientId);
    return { ok: true };
  });
}

/** Ask for one more pillar or franchise that is distinct from the current set. */
export async function addPillarItem(clientId: string, kind: string, notes?: string): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const k = KindZ.parse(kind);
    const { clientName, s, pl } = await loadPillars(clientId);
    const list = listOf(pl, k);
    if (list.length >= 8) return { ok: false, error: "That's plenty. Drop or rework one instead." };
    const label = k === "pillar" ? "content pillar" : "series idea";
    const out = await generate({
      module: ARCHITECT_MODULE,
      fun: s.funLevel,
      context: buildContext(clientName, s, "positioning"),
      task: `Suggest one more ${label} that covers ground the current set does not.${k === "pillar" ? platformsLine(s.platforms) : ""}\n\nCurrent set:\n${list
        .map((x) => `- ${x.name} (${x.status === "drop" ? "dropped, do not bring back" : x.status === "keep" ? "kept" : "not decided"})${feedbackOf(x)}`)
        .join("\n")}${notesLine(notes)}`,
      schema: k === "pillar" ? PillarItemZ : FranchiseZ,
      effort: "medium",
    });
    list.push({ ...out, status: null } as PillarItem & FranchiseItem);
    await db.strategy.update({ where: { id: s.id }, data: { pillars: json(pl) } });
    revalidate(clientId);
    return { ok: true };
  });
}

const SectionZ = z.enum(["audience", "positioning", "pillars"]);

export async function approveSection(clientId: string, section: string, choice?: number): Promise<ActionResult> {
  return run(async () => {
    const user = await requireTeam();
    const sec = SectionZ.safeParse(section);
    if (!sec.success) return { ok: false, error: "Unknown section" };
    const s = await getStrategy(clientId);
    const now = new Date();
    let data: Prisma.StrategyUpdateInput;
    let label: string;
    if (sec.data === "audience") {
      if (!s.audience) return { ok: false, error: "Generate the audience first" };
      data = { audienceApprovedAt: now };
      label = "Audience approved";
    } else if (sec.data === "positioning") {
      const pos = s.positioning as Positioning | null;
      if (!pos || !s.audienceApprovedAt) return { ok: false, error: "Nothing to approve yet" };
      const pick = choice ?? s.positioningChoice ?? pos.recommended;
      if (!pos.alternatives[pick]) return { ok: false, error: "Pick an alternative" };
      data = { positioningApprovedAt: now, positioningChoice: pick };
      label = `Positioning approved: ${pos.alternatives[pick].name}`;
    } else {
      if (!s.pillars || !s.positioningApprovedAt) return { ok: false, error: "Nothing to approve yet" };
      const pl = s.pillars as Pillars;
      const left = pendingReview(pl);
      if (!left.kept) return { ok: false, error: "Keep at least one pillar" };
      // Only kept items matter: anything still undecided is dropped on approval.
      const settle = <T extends { status?: "keep" | "drop" | null }>(x: T): T => (x.status ? x : { ...x, status: "drop" });
      const settled: Pillars = { ...pl, pillars: pl.pillars.map(settle), franchises: pl.franchises.map(settle) };
      data = { pillarsApprovedAt: now, pillars: json(settled) };
      const auto = left.pillars + left.franchises;
      label = `Pillars approved (${left.kept} kept${auto ? `, ${auto} undecided dropped` : ""})`;
    }
    const version = s.version + 1;
    const updated = await db.strategy.update({ where: { id: s.id }, data: { ...data, version }, include: { evidence: true } });
    await db.strategyVersion.create({
      data: {
        strategyId: s.id,
        version,
        label,
        createdById: user.id,
        snapshot: json({
          answers: updated.answers,
          evidence: updated.evidence.map(({ code, statement, classification, confidence, validation, source }) => ({
            code, statement, classification, confidence, validation, source,
          })),
          audience: updated.audience,
          positioning: updated.positioning,
          positioningChoice: updated.positioningChoice,
          pillars: updated.pillars,
          platforms: updated.platforms,
          funLevel: updated.funLevel,
        }),
      },
    });
    revalidate(clientId);
    return { ok: true };
  });
}

/** Reopening a section also reopens everything that depends on it. */
export async function reopenSection(clientId: string, section: string): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const sec = SectionZ.safeParse(section);
    if (!sec.success) return { ok: false, error: "Unknown section" };
    const data: Prisma.StrategyUpdateInput =
      sec.data === "audience"
        ? { audienceApprovedAt: null, positioningApprovedAt: null, pillarsApprovedAt: null }
        : sec.data === "positioning"
          ? { positioningApprovedAt: null, pillarsApprovedAt: null }
          : { pillarsApprovedAt: null };
    await db.strategy.update({ where: { clientId }, data });
    revalidate(clientId);
    return { ok: true };
  });
}

export async function choosePositioning(clientId: string, choice: number): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const s = await getStrategy(clientId);
    if (s.positioningApprovedAt) return { ok: false, error: "Reopen positioning to change the choice" };
    await db.strategy.update({ where: { id: s.id }, data: { positioningChoice: choice } });
    revalidate(clientId);
    return { ok: true };
  });
}

// ==========================================================================
// Ideate / Validate / Craft
// ==========================================================================

const IDEATE_MODULE = `Module: Ideate (creative intelligence). Turn topics into premises: consumer insight + brand truth + audience payoff. A premise contains an inherently interesting situation, contradiction, question, discovery or experience ("HDB upgrading" is a topic; "How months of preparation helped a client secure their next home shortly after MOP" is a premise). Every idea must show why the audience cares, why this client should tell it, what sustains attention and what the audience gains. Reject ideas that could be swapped into any competitor's calendar.
Mechanisms: curiosity gap, narrative transportation, self-referencing, surprise, emotional arousal, social identification, social transmission, cognitive fluency, parasocial familiarity, anticipation, participation, productive tension. Pick one primary mechanism deliberately.
Structures: problem-solving, investigation, perspective shift, personal reflection, dilemma, situational comedy, visual demonstration, transformation, episodic journey.
Formats: reel or tiktok for short video, carousel for multi-slide, static for a single image.
Never fabricate events, results or quotes; build on the evidence and say which codes support each premise.`;

export async function generatePremises(clientId: string, notes?: string): Promise<ActionResult<{ count: number }>> {
  return run(async () => {
    await requireTeam();
    const { clientName, s } = await load(clientId);
    if (!s.pillarsApprovedAt) return { ok: false, error: "Approve the pillars first" };
    const existing = await db.premise.findMany({ where: { strategyId: s.id }, select: { title: true, premise: true } });
    const out = await generate({
      module: IDEATE_MODULE,
      fun: s.funLevel,
      context: buildContext(clientName, s, "pillars"),
      task: `Generate 6 distinct premises spread across the approved pillars, objectives and chosen platforms, varying mechanism, structure and format. Pick formats native to the platforms chosen, and write each premise the way it would work there.${socialLine(s)}${
        existing.length
          ? `\n\nThese already exist; do not repeat or lightly reword them:\n${existing.map((p) => `- ${p.title}: ${p.premise}`).join("\n")}`
          : ""
      }${notesLine(notes)}`,
      schema: PremisesZ,
      effort: "high",
      maxTokens: 24000,
    });
    await db.premise.createMany({
      data: out.premises.slice(0, 10).map((p) => ({
        ...p,
        strategyId: s.id,
        clientId,
        strategyVersion: s.version,
      })),
    });
    revalidate(clientId);
    return { ok: true, data: { count: out.premises.length } };
  });
}

async function loadPremise(id: string) {
  const p = await db.premise.findUnique({ where: { id } });
  if (!p) throw new AiError("That premise no longer exists.");
  const { clientName, s } = await load(p.clientId);
  return { p, clientName, s };
}

function premiseText(p: { title: string; premise: string; pillar: string; objective: string; mechanism: string; structure: string; format: string; audiencePayoff: string; whyClient: string; evidenceCodes: number[]; craft?: unknown }) {
  const craft = p.craft as Craft | null | undefined;
  return [
    `Title: ${p.title}`,
    `Premise: ${p.premise}`,
    `Pillar: ${p.pillar} · Objective: ${p.objective} · Format: ${p.format}`,
    `Mechanism: ${p.mechanism} · Structure: ${p.structure}`,
    `Audience payoff: ${p.audiencePayoff}`,
    `Why this client: ${p.whyClient}`,
    `Evidence: ${p.evidenceCodes.map((c) => `E${c}`).join(", ") || "none cited"}`,
    craft ? `\nDraft execution:\nHook: ${craft.hook}\nBeats:\n${craft.beats.map((b) => `- ${b.beat}: ${b.text}`).join("\n")}\nScript:\n${craft.script}` : "",
  ].join("\n");
}

export async function critiquePremise(id: string): Promise<ActionResult<{ score: number }>> {
  return run(async () => {
    await requireTeam();
    const { p, clientName, s } = await loadPremise(id);
    // The critic sees the client context and the draft only: no ideator rationale beyond the premise itself.
    const out = await generate({
      fun: s.funLevel,
      module: `Module: Independent creative critic. Judge the idea against the creative tone set below: an idea that is duller than that tone is weaker, not safer. You did not write this idea and you are not anchored by its author. Score each criterion 1 to 5 (1 poor, 3 adequate, 5 exceptional) with rationale and a specific improvement:\n${CRITERIA.map((c, i) => `${i + 1}. ${c}`).join("\n")}\nThen check the mandatory gates, which supersede scores: ${GATES.join(", ")}. Mark unknowns as pending rather than passed. Question unsupported assumptions, detect interchangeable ideas, consider second-order consequences and name the weakest beat. You may recommend rejection. Verdict thresholds: 40-50 ready for human review, 30-39 refine, below 30 rework; a failed gate is never ready.`,
      context: buildContext(clientName, s, "pillars"),
      task: `Critique this content idea:\n\n${premiseText(p)}`,
      schema: CritiqueZ,
      effort: "high",
    });
    const scores = CRITERIA.map((c, i) => {
      const m = out.scores.find((x) => x.criterion.toLowerCase().startsWith(c.toLowerCase().slice(0, 8))) ?? out.scores[i];
      return { criterion: c, score: Math.min(5, Math.max(1, m?.score ?? 1)), rationale: m?.rationale ?? "", improvement: m?.improvement ?? "" };
    });
    const total = scores.reduce((a, b) => a + b.score, 0);
    const failed = out.gates.some((g) => g.status === "fail");
    const critique: Critique = { ...out, scores, total };
    await db.premise.update({
      where: { id },
      data: {
        critique: json(critique),
        score: total,
        status: p.status === "sent" ? "sent" : total >= PASS_SCORE && !failed && out.verdict !== "reject" ? "ready" : "needs_work",
      },
    });
    revalidate(p.clientId);
    return { ok: true, data: { score: total } };
  });
}

export async function refinePremise(id: string, notes: string): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const { p, clientName, s } = await loadPremise(id);
    if (p.status === "sent") return { ok: false, error: "This premise is already in Ideas" };
    const c = p.critique as Critique | null;
    const out = await generate({
      module: IDEATE_MODULE,
      fun: s.funLevel,
      context: buildContext(clientName, s, "pillars"),
      task: `Revise this premise. Keep what works; fix what the critic and the team flagged. It may change substantially if the core is weak.\n\n${premiseText({ ...p, craft: null })}${
        c ? `\n\nCritic (${c.total}/50, verdict ${c.verdict}): ${c.summary}\nWeakest element: ${c.weakest}\nImprovements:\n${c.scores.filter((x) => x.score <= 3).map((x) => `- ${x.criterion}: ${x.improvement}`).join("\n")}\nGates not passed: ${c.gates.filter((g) => g.status !== "pass").map((g) => `${g.gate} (${g.status}): ${g.note}`).join("; ") || "none"}` : ""
      }${notesLine(notes)}`,
      schema: PremiseItemOutZ,
      effort: "high",
    });
    const history = [...((p.history as unknown[]) ?? []), { at: new Date().toISOString(), title: p.title, premise: p.premise, score: p.score, critique: p.critique, notes: notes || null }];
    await db.premise.update({
      where: { id },
      data: { ...out, history: json(history), critique: Prisma.DbNull, score: null, craft: Prisma.DbNull, status: "drafted" },
    });
    revalidate(p.clientId);
    return { ok: true };
  });
}

export async function craftPremise(id: string): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const { p, clientName, s } = await loadPremise(id);
    const out = await generate({
      fun: s.funLevel,
      module: `Module: Craft (storytelling and communications). Use a flexible arc for short video: entry (0-4s, why should I care), stakes (4-12s), progression (12-28s), payoff (28-40s), landing (40-45s). Aim for 85 to 100 spoken words for 45 seconds. For carousels, beats are slides and the script is slide copy; for statics, one strong visual and line. Causal storytelling: every beat reveals information, raises stakes, shows character, changes understanding or progresses to resolution. The hook must match the actual story. One central takeaway, concrete spoken language, no internal strategy in the VO, no end card. CTA only if it fits the objective. Shotlist rows: visual action, shot type (Human, Close up, B-roll, Wide, Product, Screen, other), spoken line. List anything that must be verified with the client before filming.`,
      context: buildContext(clientName, s, "pillars"),
      task: `Develop this premise into a production-ready draft:\n\n${premiseText({ ...p, craft: null })}`,
      schema: CraftZ,
      effort: "medium",
    });
    await db.premise.update({ where: { id }, data: { craft: json(out) } });
    revalidate(p.clientId);
    return { ok: true };
  });
}

export async function setPremiseRejected(id: string, rejected: boolean): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const p = await db.premise.findUnique({ where: { id } });
    if (!p) return { ok: false, error: "That premise no longer exists" };
    if (p.status === "sent") return { ok: false, error: "This premise is already in Ideas" };
    const status = rejected ? "rejected" : p.score == null ? "drafted" : p.score >= PASS_SCORE ? "ready" : "needs_work";
    await db.premise.update({ where: { id }, data: { status } });
    revalidate(p.clientId);
    return { ok: true };
  });
}

const SendZ = z.object({
  format: z.enum(["reel", "tiktok", "carousel", "static", "video"]),
  platforms: z.array(z.enum(["ig", "tiktok", "fb", "yt_shorts"])).max(4),
});

export async function sendPremiseToIdeas(id: string, input: z.input<typeof SendZ>): Promise<ActionResult<{ ideaId: string }>> {
  return run(async () => {
    const user = await requireTeam();
    const parsed = SendZ.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Check the format and platforms" };
    const p = await db.premise.findUnique({ where: { id } });
    if (!p) return { ok: false, error: "That premise no longer exists" };
    if (p.ideaId) return { ok: true, data: { ideaId: p.ideaId } };
    const craft = p.craft as Craft | null;
    const notes = [
      `Premise: ${p.premise}`,
      `Why us: ${p.whyClient}`,
      `Audience payoff: ${p.audiencePayoff}`,
      `Pillar: ${p.pillar} · Objective: ${p.objective} · Mechanism: ${p.mechanism} · Structure: ${p.structure}`,
      p.score != null ? `Critic score: ${p.score}/50` : null,
      craft?.beats.length ? `\nBeats:\n${craft.beats.map((b) => `- ${b.beat}: ${b.text}`).join("\n")}` : null,
      craft?.script ? `\nScript:\n${craft.script}` : null,
      craft?.caption ? `\nCaption:\n${craft.caption}` : null,
      craft?.evidenceToVerify.length ? `\nVerify before filming:\n${craft.evidenceToVerify.map((x) => `- ${x}`).join("\n")}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    const idea = await db.$transaction(async (tx) => {
      const idea = await tx.idea.create({
        data: {
          clientId: p.clientId,
          title: p.title.slice(0, 200),
          format: toIdeaFormat(parsed.data.format),
          formats: [toIdeaFormat(parsed.data.format)],
          platforms: parsed.data.platforms,
          hook: craft?.hook || null,
          keyMessage: craft?.keyMessage || null,
          cta: craft?.cta || null,
          notes,
          ownerId: user.id,
          createdById: user.id,
          activities: { create: { userId: user.id, type: "idea.created", payload: { from: "strategy", premiseId: p.id } } },
          shots: craft?.shotlist.length
            ? {
                create: craft.shotlist.map((s, i) => ({
                  position: (i + 1) * 1000,
                  title: s.visual.slice(0, 500),
                  shotType: s.shotType || null,
                  notes: s.vo || null,
                })),
              }
            : undefined,
        },
        select: { id: true },
      });
      await tx.premise.update({ where: { id }, data: { ideaId: idea.id, status: "sent" } });
      return idea;
    });
    revalidate(p.clientId);
    return { ok: true, data: { ideaId: idea.id } };
  });
}

// ==========================================================================
// Social analysis (MajorSignal exports)
// ==========================================================================

const MAX_EXPORT = 6_000_000;

export async function addSocialAnalysis(
  clientId: string,
  input: { platform: string; fileName: string; text: string },
): Promise<ActionResult<{ id: string; handle: string | null; platform: string }>> {
  return run<{ id: string; handle: string | null; platform: string }>(async () => {
    await requireTeam();
    if (input.text.length > MAX_EXPORT) return { ok: false, error: "That file is too big (6 MB max)" };
    let data: unknown;
    try {
      data = JSON.parse(input.text);
    } catch {
      return { ok: false, error: "That file isn't valid JSON" };
    }
    if (!data || typeof data !== "object") return { ok: false, error: "That file has no analysis in it" };
    const found = detectAccount(data);
    const platform = SOCIAL_PLATFORMS.some((p) => p.id === input.platform) ? input.platform : (found.platform ?? "instagram");
    const s = await getStrategy(clientId);
    const row = await db.socialAnalysis.create({
      data: { strategyId: s.id, platform, handle: found.handle, fileName: input.fileName.slice(0, 200), data: json(data) },
      select: { id: true, handle: true, platform: true },
    });
    if (aiEnabled()) await startSocialDigest(clientId, row.id);
    revalidate(clientId);
    return { ok: true, data: row };
  });
}

/**
 * Starts the analysis in the background and returns straight away. The page polls
 * until digestedAt or analysisError is set. A server action that waited for Claude
 * would hold up every other refresh and action on the page for a minute or more.
 */
export async function analyseSocial(clientId: string, id: string): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const s = await getStrategy(clientId);
    const row = await db.socialAnalysis.findFirst({ where: { id, strategyId: s.id }, select: { id: true } });
    if (!row) return { ok: false, error: "That analysis is gone" };
    startSocialDigest(clientId, id);
    revalidate(clientId);
    return { ok: true };
  });
}

function startSocialDigest(clientId: string, id: string) {
  // The update runs before the response so the page shows "Reading" on the next render.
  const started = db.socialAnalysis.update({ where: { id }, data: { analysingAt: new Date(), analysisError: null } });
  after(async () => {
    await started;
    let error: string | null = null;
    try {
      await digestSocial(clientId, id);
    } catch (e) {
      if (!(e instanceof AiError)) console.error("Social analysis failed", e);
      error = e instanceof AiError ? e.message : "The analysis failed. Try again.";
    }
    await db.socialAnalysis.updateMany({ where: { id }, data: { analysingAt: null, analysisError: error } }).catch(() => {});
  });
  return started;
}

async function digestSocial(clientId: string, id: string) {
  const { clientName, s } = await load(clientId);
  const row = await db.socialAnalysis.findFirst({ where: { id, strategyId: s.id } });
  if (!row) return;
  const name = SOCIAL_PLATFORMS.find((p) => p.id === row.platform)?.name ?? row.platform;
  const others = { ...s, socials: s.socials.filter((x) => x.id !== id) };
  const out = await generate({
    module:
      "Module: Social audit. You read a MajorSignal export of a brand's own social account and turn it into direction for the content strategy. A MajorSignal export has result.posts (each with format, date, caption, views, likes, comments, shares, hashtags, engagementScore, and pillar, a 0-based index into report.contentPillars), result.stats (account averages and format mix), result.topIds and result.worstIds (post ids of the best and worst performers), and result.report: profileSnapshot, contentPillars, hookAnalysis, copyStrategy, engagementPatterns, creativeOpportunities, contentGaps (with impact), positioning (axes, landscape of similar accounts, whitespace), paidAdPotential and strategistVerdict. Treat MajorSignal's report as a strong first read: carry its creative opportunities and content gaps into your opportunity areas (impact becomes priority, merge duplicates), but check each claim against the post numbers and correct it where the data disagrees. Judge posts against the account's own averages, not big creators. Name real posts and numbers as proof. Separate what the data shows from what you infer, and do not invent numbers that aren't in the export. Other exports may use a different layout; read whatever is there the same way." + " Keep it tight: at most 5 points in working, 4 in notWorking, 5 audience signals, 6 opportunities and 4 gaps, each a sentence or two.",
    context: buildContext(clientName, others, "discovery"),
    task: `Here is the MajorSignal export for the client's ${name} account${row.handle ? ` @${row.handle}` : ""} (file: ${row.fileName}). Digest it: who the account is, how it performs, what works, what doesn't, what the audience signals say, how it sounds today, which hooks and copy work, the open positioning space, and the content opportunity areas worth pursuing, ranked by priority. Tie opportunities to the client's interview answers where they fit.\n\n<majorsignal_export>\n${compactExport(row.data)}\n</majorsignal_export>`,
    schema: SocialDigestZ,
    effort: "low",
    maxTokens: 8000,
  });
  await db.socialAnalysis.updateMany({ where: { id }, data: { digest: json(out), digestedAt: new Date() } });
}

export async function deleteSocialAnalysis(clientId: string, id: string): Promise<ActionResult> {
  return run(async () => {
    await requireTeam();
    const s = await getStrategy(clientId);
    await db.socialAnalysis.deleteMany({ where: { id, strategyId: s.id } });
    revalidate(clientId);
    return { ok: true };
  });
}

// ==========================================================================
// Critic for ideas on the Ideas tab (same criteria and gates as premises)
// ==========================================================================

export async function critiqueIdea(ideaId: string): Promise<ActionResult<{ score: number }>> {
  return run(async () => {
    await requireTeam();
    const idea = await db.idea.findUnique({
      where: { id: ideaId },
      include: { shots: { orderBy: { position: "asc" }, select: { title: true, shotType: true, notes: true } }, refs: { select: { label: true, url: true } } },
    });
    if (!idea) return { ok: false, error: "That idea no longer exists" };
    const { clientName, s } = await load(idea.clientId);
    const brief = (idea.brief ?? {}) as Record<string, unknown>;
    const briefLines = ["objective", "mustInclude", "onScreenText", "music", "avoid"]
      .map((k) => (typeof brief[k] === "string" && (brief[k] as string).trim() ? `${k}: ${(brief[k] as string).trim()}` : null))
      .filter(Boolean);
    const text = [
      `Title: ${idea.title}`,
      `Format: ${idea.format} · Platforms: ${idea.platforms.join(", ") || "not set"}`,
      idea.hook ? `Hook: ${idea.hook}` : "Hook: not written yet",
      idea.keyMessage ? `Key message: ${idea.keyMessage}` : null,
      idea.cta ? `CTA: ${idea.cta}` : null,
      idea.notes ? `Notes: ${idea.notes}` : null,
      briefLines.length ? `Brief:\n${briefLines.join("\n")}` : null,
      idea.refs.length ? `References: ${idea.refs.map((r) => [r.url, r.label].filter(Boolean).join(": ")).join("; ")}` : null,
      idea.shots.length
        ? `Shotlist:\n${idea.shots.map((x, i) => `${i + 1}. ${x.title}${x.shotType ? ` (${x.shotType})` : ""}${x.notes ? `, VO: ${x.notes}` : ""}`).join("\n")}`
        : null,
    ]
      .filter(Boolean)
      .join("\n");
    const out = await generate({
      fun: s.funLevel,
      module: `Module: Independent creative critic. Judge the idea against the creative tone set below: an idea that is duller than that tone is weaker, not safer. You did not write this idea and you are not anchored by its author. It may be a rough team idea rather than a full premise, so judge what is there and treat missing parts as weaknesses with concrete fixes. Score each criterion 1 to 5 (1 poor, 3 adequate, 5 exceptional) with rationale and a specific improvement:\n${CRITERIA.map((c, i) => `${i + 1}. ${c}`).join("\n")}\nThen check the mandatory gates, which supersede scores: ${GATES.join(", ")}. Mark unknowns as pending rather than passed. Question unsupported assumptions, detect interchangeable ideas, consider second-order consequences and name the weakest beat. Check the copy against the writing rules and the brand kit. You may recommend rejection. Verdict thresholds: 40-50 ready for human review, 30-39 refine, below 30 rework; a failed gate is never ready.`,
      context: buildContext(clientName, s, "pillars"),
      task: `Critique this content idea:\n\n${text}`,
      schema: CritiqueZ,
      effort: "high",
    });
    const scores = CRITERIA.map((c, i) => {
      const m = out.scores.find((x) => x.criterion.toLowerCase().startsWith(c.toLowerCase().slice(0, 8))) ?? out.scores[i];
      return { criterion: c, score: Math.min(5, Math.max(1, m?.score ?? 1)), rationale: m?.rationale ?? "", improvement: m?.improvement ?? "" };
    });
    const total = scores.reduce((a, b) => a + b.score, 0);
    const critique: Critique = { ...out, scores, total };
    await db.idea.update({ where: { id: ideaId }, data: { critique: json(critique), critiqueScore: total, critiquedAt: new Date() } });
    revalidatePath(`/c/${idea.clientId}`);
    revalidatePath(`/c/${idea.clientId}/ideas/${ideaId}`);
    return { ok: true, data: { score: total } };
  });
}
