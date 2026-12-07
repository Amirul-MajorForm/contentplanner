import { z } from "zod";

/** Slide looks. Each is an original layout in the style of a familiar phone screen. */
export const SLIDE_FORMATS = [
  { id: "notes", name: "Notes card", hint: "A notes-app card over a photo, with an optional checklist" },
  { id: "text", name: "Text messages", hint: "Chat bubbles over a photo. Start a line with > for a reply" },
  { id: "headline", name: "Bold headline", hint: "Big words over a photo, with a small line under them" },
  { id: "post", name: "Post card", hint: "A Threads or X style post over a photo" },
  { id: "checklist", name: "Checklist", hint: "A titled list with ticks, over a photo or plain" },
  { id: "quote", name: "Quote", hint: "One line, big, with who said it" },
] as const;
export type SlideFormat = (typeof SLIDE_FORMATS)[number]["id"];
export const FORMAT_IDS = SLIDE_FORMATS.map((f) => f.id) as [SlideFormat, ...SlideFormat[]];

export const ASPECTS = [
  { id: "4:5", label: "4:5 Instagram", w: 1080, h: 1350 },
  { id: "1:1", label: "1:1 Square", w: 1080, h: 1080 },
  { id: "9:16", label: "9:16 Stories", w: 1080, h: 1920 },
] as const;
export type AspectId = (typeof ASPECTS)[number]["id"];
export const aspectOf = (id: string) => ASPECTS.find((a) => a.id === id) ?? ASPECTS[0];

export type Slide = {
  id: string;
  format: SlideFormat;
  title: string;
  body: string;
  items: string[];
  photoId: string | null;
};
export type Pointer = { text: string; picked: boolean };
export type Pointers = { hooks: Pointer[]; points: Pointer[] };

export const newSlideId = () => Math.random().toString(36).slice(2, 10);

export const SlideInZ = z.object({
  id: z.string().min(1).max(20),
  format: z.enum(FORMAT_IDS),
  title: z.string().max(300),
  body: z.string().max(2000),
  items: z.array(z.string().max(300)).max(12),
  photoId: z.string().max(40).nullable(),
});

/** What Claude writes for one slide. */
export const SlideOutZ = z.object({
  format: z.enum(FORMAT_IDS),
  title: z.string().describe("Notes card heading, headline, checklist title, chat contact name, or quote attribution"),
  body: z.string().describe("Main text. For text messages, one bubble per line; start a line with > for the reply side"),
  items: z.array(z.string()).describe("Checklist or notes items; empty when the format doesn't use them"),
});
export const PointersOutZ = z.object({
  hooks: z.array(z.string()).describe("Cover-slide hooks, each under 12 words"),
  points: z.array(z.string()).describe("Talking points, one idea each, under 25 words"),
});
export const SlidesOutZ = z.object({
  slides: z.array(SlideOutZ),
  caption: z.string().describe("Post caption in the client's voice, with line breaks, no hashtag wall"),
});

export const CAROUSEL_MODULE = `Module: Carousel writer. Write Instagram, TikTok photo-mode and LinkedIn document carousels that feel native, like a real person's phone screens, not a designed ad.
Slide 1 is the cover: a hook that earns the swipe. Each later slide carries one idea, short enough to read in three seconds. The last slide lands the payoff; add a call to action only if it fits.
Formats: notes (a notes-app card: title plus short lines or items), text (chat bubbles: one bubble per line, start a line with > for the other person), headline (big words in title, one small line in body), post (a short social post in body), checklist (title plus 3 to 6 items), quote (one line in body, who said it in title).
Keep words few. Use *word* to highlight a word and ~word~ to cross one out, sparingly. Never invent testimonials, results or quotes; quotes must come from the brief or the client's own material, otherwise use a notes or headline slide.`;

/** Turn *highlight* and ~strike~ into spans. Returns plain segments for rendering. */
export function parseMarks(text: string): { t: string; mark?: "hi" | "strike" }[] {
  const out: { t: string; mark?: "hi" | "strike" }[] = [];
  const re = /\*([^*\n]+)\*|~([^~\n]+)~/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ t: text.slice(last, m.index) });
    out.push(m[1] != null ? { t: m[1], mark: "hi" } : { t: m[2], mark: "strike" });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ t: text.slice(last) });
  return out;
}
