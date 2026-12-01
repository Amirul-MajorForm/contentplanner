import type { Accent, Format, Platform, Stage } from "@prisma/client";

export const STAGES: { id: Exclude<Stage, "archived">; label: string }[] = [
  { id: "idea", label: "Ideas" },
  { id: "shortlist", label: "Shortlist" },
  { id: "confirmed", label: "Confirmed" },
  { id: "posted", label: "Posted" },
];

export const STAGE_LABEL: Record<Stage, string> = {
  idea: "Idea",
  shortlist: "Shortlist",
  confirmed: "Confirmed",
  posted: "Posted",
  archived: "Archived",
};

/** Status-pill tone per stage (DESIGN.md 7, status pill). */
export const STAGE_TONE: Record<Stage, "scheduled" | "setup" | "live" | "ended" | "paused"> = {
  idea: "scheduled",
  shortlist: "paused",
  confirmed: "live",
  posted: "setup",
  archived: "ended",
};

export const FORMATS: { id: Format; label: string; plural: string }[] = [
  { id: "reel", label: "Reel", plural: "Reels" },
  { id: "tiktok", label: "TikTok", plural: "TikTok" },
  { id: "carousel", label: "Carousel", plural: "Carousel" },
  { id: "static", label: "Static", plural: "Static" },
];
export const FORMAT_LABEL = Object.fromEntries(FORMATS.map((f) => [f.id, f.label])) as Record<Format, string>;

export const PLATFORMS: { id: Platform; label: string }[] = [
  { id: "ig", label: "IG" },
  { id: "tiktok", label: "TikTok" },
  { id: "fb", label: "FB" },
  { id: "yt_shorts", label: "YouTube Shorts" },
];
export const PLATFORM_LABEL = Object.fromEntries(PLATFORMS.map((p) => [p.id, p.label])) as Record<Platform, string>;

export function platformsText(p: Platform[]) {
  if (p.length === 0) return "—";
  if (p.length === 1) return `${PLATFORM_LABEL[p[0]]} only`;
  return p.map((x) => PLATFORM_LABEL[x]).join(" + ");
}

export const ACCENTS: Accent[] = ["blue", "plum", "green", "teal"];

export const DASH = "—";
