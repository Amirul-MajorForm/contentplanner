/**
 * MajorForm Content Intelligence Framework: shared definitions and the shapes
 * of every model output. Used on both server (validation) and client (types).
 */
import { z } from "zod";

/**
 * The 10 essential discovery questions. Ids are kept from the original 15-question
 * interview so saved answers and evidence still line up; show `n` to people.
 */
export const QUESTIONS = [
  { id: 1, n: 1, key: "Origin and motivation", q: "How did you get started, what has shaped the way you work, and what keeps you doing it?" },
  { id: 3, n: 2, key: "Values and convictions", q: "What would you never compromise on, and what do you believe about your industry that others might disagree with?" },
  { id: 6, n: 3, key: "Differentiation", q: "What are you particularly good at, or do that others might find excessive or unusual, that customers or competitors may not immediately notice?" },
  { id: 8, n: 4, key: "Proof", q: "Tell us about a memorable customer situation, difficult problem or achievement. What happened, what did you do, and what was the outcome?" },
  { id: 9, n: 5, key: "Personality", q: "How would friends or colleagues describe you, what do they tease you about, and what might surprise customers about you?" },
  { id: 10, n: 6, key: "Audience", q: "Who are your customers today, and which types of customers would you ideally like more of?" },
  { id: 11, n: 7, key: "Buying situations and tensions", q: "What is happening in a customer's life or business before they come to you, and what worries, confuses or stops them from acting?" },
  { id: 13, n: 8, key: "Customer perception", q: "Why do customers choose you, what do they appreciate that you didn't expect, and what would you like them to say when recommending you?" },
  { id: 14, n: 9, key: "Editorial identity", q: "What would you like to be known for, what should people gain from following you, and which creators or communication styles feel natural to you?" },
  { id: 15, n: 10, key: "Commercial success", q: "Which products, services or customer actions matter most, and what would make this social media engagement successful for you?" },
] as const;
export type Question = (typeof QUESTIONS)[number];

/** Questions from the older 15-question interview. Answers already given still feed the strategy. */
export const RETIRED_QUESTIONS: Record<number, { key: string; q: string }> = {
  2: { key: "Motivation", q: "What part of your work gives you the most satisfaction, and what keeps you doing it?" },
  4: { key: "Conviction", q: "What do you believe about your industry that others might disagree with, or what have you changed your mind about over time?" },
  5: { key: "Judgement", q: "When would you advise someone against buying your product or using your service?" },
  7: { key: "Behavioural signatures", q: "What do you do in your work that other people might find excessive, unusual or amusing?" },
  12: { key: "Consumer tension", q: "What are customers most worried, confused or embarrassed about, and what stops them from taking action?" },
};

export const MIN_ANSWERS = 5;

export const STAGES = ["Discover", "Understand", "Position", "Architect", "Ideate", "Craft", "Validate", "Learn"] as const;

export const SECTIONS = [
  { id: "discovery", label: "Discovery" },
  { id: "evidence", label: "Evidence bank" },
  { id: "socials", label: "Social analysis" },
  { id: "audience", label: "Audience" },
  { id: "positioning", label: "Positioning" },
  { id: "platforms", label: "Platforms" },
  { id: "pillars", label: "Pillars" },
] as const;
export type SectionId = (typeof SECTIONS)[number]["id"];

export const EVIDENCE_CLASSES = ["observed", "reported", "inferred", "unvalidated"] as const;
export type EvidenceClass = (typeof EVIDENCE_CLASSES)[number];
export const EVIDENCE_LABEL: Record<EvidenceClass, string> = {
  observed: "Observed",
  reported: "Reported",
  inferred: "Inferred",
  unvalidated: "Not sure yet",
};
export const CONFIDENCES = ["low", "medium", "high"] as const;
export const VALIDATIONS = ["pending", "confirmed", "disputed", "rejected"] as const;

export const CRITERIA = [
  "Strategic relevance",
  "Premise strength beyond the hook",
  "Consumer relevance",
  "Narrative progression",
  "Emotional engagement",
  "Distinctiveness",
  "Credibility / evidence",
  "Clarity / natural voice",
  "Visual storytelling",
  "Audience payoff",
] as const;

export const GATES = [
  "Factual accuracy",
  "Authenticity",
  "Substantiation",
  "Regulatory compliance",
  "Consent / privacy",
  "Brand safety",
  "Feasibility",
  "Client approval",
] as const;

export const PASS_SCORE = 40;
export const REFINE_SCORE = 30;

export type Answer = { text: string; cls?: EvidenceClass; followUps?: { q: string; a: string }[] };
export type Answers = Record<string, Answer>;

// --------------------------------------------------------------------------
// Model output shapes. Kept free of numeric bounds (structured outputs
// ignore them); the server clamps where it matters.
// --------------------------------------------------------------------------

const Cls = z.enum(EVIDENCE_CLASSES);
const Conf = z.enum(CONFIDENCES);
const FormatZ = z.enum(["reel", "tiktok", "carousel", "static"]);

export const FollowUpZ = z.object({
  needed: z.boolean().describe("False when the answer is already specific enough"),
  question: z.string().describe("One short follow-up question, or empty"),
});

export const AudienceZ = z.object({
  summary: z.string(),
  segments: z.array(
    z.object({
      name: z.string(),
      priority: z.enum(["primary", "secondary"]),
      description: z.string(),
      needs: z.string().describe("Functional, emotional and social needs"),
      tensions: z.string().describe("Worries, misconceptions and barriers"),
      language: z.string().describe("How they talk about it, in their words where known"),
      evidenceCodes: z.array(z.number().int()),
    }),
  ),
  entryPoints: z.array(z.object({ situation: z.string(), segment: z.string() })),
  insights: z.array(z.object({ statement: z.string(), classification: Cls, evidenceCodes: z.array(z.number().int()) })),
  gaps: z.array(z.string()).describe("Missing information worth validating"),
});
export type Audience = z.infer<typeof AudienceZ>;

export const PositioningZ = z.object({
  alternatives: z.array(
    z.object({
      name: z.string(),
      essence: z.string(),
      statement: z.string(),
      functionalValue: z.string(),
      emotionalValue: z.string(),
      editorialPromise: z.string(),
      personalityFilter: z.string(),
      distinctiveAssets: z.array(z.string()),
      boundaries: z.array(z.string()),
      gains: z.array(z.string()),
      givesUp: z.array(z.string()),
      risks: z.array(z.string()),
      confidence: Conf,
      evidenceCodes: z.array(z.number().int()),
    }),
  ),
  recommended: z.number().int().describe("Zero-based index of the recommended alternative"),
  reasoning: z.string(),
  counterargument: z.string(),
});
export type Positioning = z.infer<typeof PositioningZ>;

export const PillarItemZ = z.object({
  name: z.string(),
  territory: z.enum(["Human", "Perspective", "Practice", "Shared"]),
  description: z.string(),
  primaryObjective: z.string(),
  entryPoints: z.array(z.string()),
  exampleTopics: z.array(z.string()),
  platformAngles: z
    .array(z.object({ platform: z.string().describe("Platform name"), angle: z.string().describe("One sentence on how this pillar plays there") }))
    .describe("One entry per chosen platform"),
});
/** Where the content will run. The brief tells Claude how each platform changes the pillar approach. */
export const PLATFORMS = [
  { id: "tiktok", name: "TikTok", hint: "Entertainment first, trends, native-feeling video",
    brief: "TikTok: discovery through the For You feed, so content must work for strangers in the first second. Native, lo-fi, personality-led video; trends, sounds, POVs, skits, stitches and replies to comments. Entertainment and relatability beat polish; education works when it feels like a friend talking." },
  { id: "instagram", name: "Instagram", hint: "Reels for reach, carousels to save, a feed that looks considered",
    brief: "Instagram: Reels for reach, carousels for saves and shares, statics and Stories for the existing community. Slightly more aesthetic and brand-consistent than TikTok; the profile grid is a shop window, so the feed should look considered." },
  { id: "linkedin", name: "LinkedIn", hint: "Professional audience, opinions, lessons and proof",
    brief: "LinkedIn: professionals scrolling during the workday. Strong opinions, lessons learnt, behind-the-scenes of the business, results with numbers, founder and team voices. Document carousels and talking-head video do well. Humour still works when it is about work life; avoid consumer-style trends and hard selling." },
  { id: "youtube", name: "YouTube Shorts", hint: "Searchable, evergreen, binge-able short video",
    brief: "YouTube Shorts: short vertical video with a longer shelf life and search discovery. Clear, evergreen topics, satisfying payoffs, series people can binge, and titles that match what people search for." },
  { id: "facebook", name: "Facebook", hint: "Older, local, community audience",
    brief: "Facebook: older and more local audiences, groups and community. Warm, familiar, shareable content; practical tips, local relevance, nostalgia and stories people pass on to family." },
  { id: "threads", name: "Threads / X", hint: "Text first, quick takes, conversation",
    brief: "Threads and X: text-first conversation. Quick takes, hot opinions, observations, threads that teach something in a few posts, and replies that start discussion. Wit and timeliness matter more than production." },
] as const;
export type PlatformId = (typeof PLATFORMS)[number]["id"];
export const platformName = (id: string) => PLATFORMS.find((p) => p.id === id)?.name ?? id;

export const FranchiseZ = z.object({
  name: z.string(),
  premise: z.string(),
  mechanic: z.string().describe("The recurring opening or format mechanic"),
});
export const PillarsZ = z.object({
  pillars: z.array(PillarItemZ),
  objectiveMix: z.array(z.object({ objective: z.string(), emphasis: z.enum(["high", "medium", "low"]), why: z.string() })),
  franchises: z.array(FranchiseZ),
  voice: z.object({ do: z.array(z.string()), dont: z.array(z.string()) }),
});
/** Per-item review the team adds on top of what Claude generated. */
export type ItemReview = {
  status?: "keep" | "drop" | null;
  feedback?: string | null;
  /** The version before the last single-item regenerate, for undo. */
  previous?: Record<string, unknown> | null;
};
export type PillarItem = z.infer<typeof PillarItemZ> & ItemReview;
export type FranchiseItem = z.infer<typeof FranchiseZ> & ItemReview;
export type Pillars = Omit<z.infer<typeof PillarsZ>, "pillars" | "franchises"> & { pillars: PillarItem[]; franchises: FranchiseItem[] };
export type PillarKind = "pillar" | "franchise";

const stripReview = <T extends ItemReview>({ status: _s, feedback: _f, previous: _p, ...rest }: T) => rest;
/** What later stages see: dropped items removed, review notes stripped. */
export function approvedPillars(pl: Pillars) {
  return {
    ...pl,
    pillars: pl.pillars.filter((x) => x.status !== "drop").map(stripReview),
    franchises: pl.franchises.filter((x) => x.status !== "drop").map(stripReview),
  };
}
export function pendingReview(pl: Pillars) {
  return {
    pillars: pl.pillars.filter((x) => !x.status).length,
    franchises: pl.franchises.filter((x) => !x.status).length,
    kept: pl.pillars.filter((x) => x.status === "keep").length,
  };
}

/** The fun dial: how far ideas lean from expertise towards entertainment. */
export const FUN_LEVELS = [
  { level: 1, name: "Strictly professional", hint: "Measured and expert. Interest comes from sharp insight, not jokes." },
  { level: 2, name: "Professional with personality", hint: "Expert first, with light wit and relatable everyday moments." },
  { level: 3, name: "Playful", hint: "Useful and entertaining in equal measure. Humour, relatable situations, trends where they fit." },
  { level: 4, name: "Bold and entertaining", hint: "Entertainment leads. Skits, characters, POVs, running jokes; the expertise is the payoff." },
  { level: 5, name: "Out of this world", hint: "Absurd, surreal and high-concept. Stunts, mascots, escalating bits, still true to the brand." },
] as const;
export const clampFun = (n: unknown) => Math.min(5, Math.max(1, Math.round(Number(n)) || 3));

const FUN_BRIEFS: Record<number, string> = {
  1: "Keep ideas strictly professional: authoritative and measured, no gags or skits. Make them interesting through sharp insight, surprising facts, clear stakes and strong storytelling, never through jokes.",
  2: "Keep ideas mostly professional with visible personality: expert content carried by light wit, relatable everyday moments and a human presenter. About one idea in four can be openly funny.",
  3: "Balance usefulness and entertainment. Use humour, relatable situations, POVs, reactions and trend formats where they fit the brand. At least a third of ideas should lead with entertainment rather than information, and every pillar should have room for fun content.",
  4: "Lead with entertainment. Favour skits, recurring characters, POV comedy, unexpected comparisons, games, challenges and running jokes; make the expertise the payoff rather than the opener. Most ideas should make someone laugh, gasp or tag a friend. Series ideas should feel like shows people binge.",
  5: "Go big and unexpected. Favour absurd, surreal and high-concept ideas: stunts, mascots, exaggerated characters, parody of familiar internet formats (never of a specific copyrighted show), escalating bits and surprising set pieces. Ideas should be things nobody else in the category would dare post, while the brand facts and the client's boundaries stay true.",
};

/** Appended to the system prompt for every creative stage. */
export function funBrief(level: number) {
  const l = clampFun(level);
  return `Creative tone: fun level ${l} of 5 (${FUN_LEVELS[l - 1].name}), set by the agency team. ${FUN_BRIEFS[l]} The client's voice boundaries and the evidence still win over this setting: never fabricate, never mock the audience, and never punch down. Being professional is no excuse for being dull, and being playful is no excuse for being empty.`;
}

export const ARCHITECT_MODULE =
  "Module: Architect (content strategy). Keep subject matter (pillars), audience response (objective), creative psychology (mechanism), narrative structure and format separate. Use the editorial territories Human, Perspective, Practice and Shared as exploration ground, then derive client-specific pillars; do not force four. Objectives: discovery, affinity, authority, memory, intent, conversion, advocacy. No universal percentages. Series ideas (the franchises list) are repeatable content properties with a recurring premise or opening mechanic, not pillars. Give each series a name people would remember and want to follow. Shape pillars and series for the platforms the team chose: the same subject needs a different angle, format and tone on TikTok than on LinkedIn, and a pillar that only works on one chosen platform should say so. Write descriptions so a busy reader gets the point from the first sentence: lead with what the pillar covers in one plain sentence, then the reasoning. Keep each description under 90 words, each entry point to one sentence, and each example topic to a short headline.";

const PremiseItemZ = z.object({
  title: z.string().describe("Short working title"),
  premise: z.string().describe("The inherently interesting situation, contradiction, question or discovery"),
  pillar: z.string(),
  objective: z.string(),
  mechanism: z.string().describe("Primary creative psychology mechanism"),
  structure: z.string().describe("Narrative structure"),
  format: FormatZ,
  audiencePayoff: z.string(),
  whyClient: z.string().describe("Why only this client can tell it"),
  evidenceCodes: z.array(z.number().int()),
});
export const PremisesZ = z.object({ premises: z.array(PremiseItemZ) });
export const PremiseItemOutZ = PremiseItemZ;
export type PremiseItem = z.infer<typeof PremiseItemZ>;

export const CritiqueZ = z.object({
  scores: z.array(z.object({ criterion: z.string(), score: z.number().int(), rationale: z.string(), improvement: z.string() })),
  gates: z.array(z.object({ gate: z.string(), status: z.enum(["pass", "fail", "pending"]), note: z.string() })),
  weakest: z.string().describe("The weakest beat or element"),
  verdict: z.enum(["ready", "refine", "rework", "reject"]),
  summary: z.string(),
});
export type Critique = z.infer<typeof CritiqueZ> & { total?: number };

export const CraftZ = z.object({
  hook: z.string().describe("Opening line or on-screen opener that matches the story"),
  keyMessage: z.string(),
  cta: z.string().describe("Empty when no CTA fits the objective"),
  beats: z.array(z.object({ beat: z.string(), text: z.string() })),
  script: z.string().describe("Spoken VO or slide copy; no strategy talk"),
  shotlist: z.array(z.object({ visual: z.string(), shotType: z.string(), vo: z.string() })),
  caption: z.string(),
  evidenceToVerify: z.array(z.string()),
});
export type Craft = z.infer<typeof CraftZ>;

export function premiseBand(score: number | null | undefined): "ready" | "refine" | "rework" | null {
  if (score == null) return null;
  return score >= PASS_SCORE ? "ready" : score >= REFINE_SCORE ? "refine" : "rework";
}

// --------------------------------------------------------------------------
// Social analysis: a MajorSignal export of an Instagram or TikTok account,
// digested by Claude into what works, what doesn't and where the openings are.
// --------------------------------------------------------------------------

export const SOCIAL_PLATFORMS = [
  { id: "instagram", name: "Instagram" },
  { id: "tiktok", name: "TikTok" },
] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number]["id"];

const FindingZ = z.object({
  finding: z.string(),
  proof: z.string().describe("The numbers or posts from the export that show it"),
});

export const SocialDigestZ = z.object({
  account: z.string().describe("Who the account is and its size: handle, followers, posting rhythm, period covered"),
  summary: z.string().describe("Two or three sentences on how the account is performing and why"),
  working: z.array(FindingZ).describe("Themes, formats, hooks and styles that perform above the account's norm"),
  notWorking: z.array(FindingZ).describe("What underperforms or wastes effort"),
  audienceSignals: z.array(z.string()).describe("What comments, saves, shares and audience data say about who is watching and what they want"),
  voice: z.string().describe("How the account sounds and looks today"),
  hooksAndCopy: z.string().describe("Which hooks, captions and calls to action work or fall flat, and the fix"),
  whitespace: z.string().describe("The open positioning space versus similar accounts, if the export shows it, else empty"),
  opportunities: z.array(
    z.object({
      area: z.string().describe("A content area or approach worth doing more of, or starting"),
      why: z.string(),
      proof: z.string(),
      formats: z.string().describe("Formats and platform features that suit it"),
      priority: z.enum(["high", "medium", "low"]),
    }),
  ),
  gaps: z.array(z.string()).describe("What the export can't tell us, worth checking"),
});
export type SocialDigest = z.infer<typeof SocialDigestZ>;
