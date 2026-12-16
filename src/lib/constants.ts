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

/** Highlight colours for telling clients apart. All are dark enough for white text. */
export const CLIENT_COLORS = [
  { hex: "#2563EB", name: "Blue" },
  { hex: "#7C3AED", name: "Violet" },
  { hex: "#059669", name: "Emerald" },
  { hex: "#DB2777", name: "Pink" },
  { hex: "#EA580C", name: "Orange" },
  { hex: "#0E7490", name: "Teal" },
  { hex: "#4F46E5", name: "Indigo" },
  { hex: "#B45309", name: "Amber" },
  { hex: "#BE123C", name: "Rose" },
  { hex: "#4D7C0F", name: "Olive" },
  { hex: "#18181B", name: "Black" },
] as const;
export const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

/** Text colour that reads on top of a client colour. */
export function onColor(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.35 ? "#18181b" : "#ffffff";
}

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
