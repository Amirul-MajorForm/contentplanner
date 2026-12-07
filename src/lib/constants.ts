import type { Accent, EditStatus, Format, Platform, Stage } from "@prisma/client";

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

export const EDIT_STATUSES: { id: EditStatus; label: string; tone: "setup" | "scheduled" | "paused" | "live" }[] = [
  { id: "in_progress", label: "In progress", tone: "setup" },
  { id: "in_review", label: "In review", tone: "scheduled" },
  { id: "changes_requested", label: "Changes requested", tone: "paused" },
  { id: "approved", label: "Approved", tone: "live" },
];

export const EDIT_STATUS_LABEL = Object.fromEntries(EDIT_STATUSES.map((s) => [s.id, s.label])) as Record<EditStatus, string>;
export const EDIT_STATUS_TONE = Object.fromEntries(EDIT_STATUSES.map((s) => [s.id, s.tone])) as Record<EditStatus, string>;

/** 75 -> "1:15", 3725 -> "1:02:05" */
export function fmtTime(sec: number | null | undefined) {
  if (sec == null || !Number.isFinite(sec)) return "0:00";
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}` : `${m}:${String(r).padStart(2, "0")}`;
}

export function fmtBytes(n: number) {
  return n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1024 ** 2))} MB`;
}
