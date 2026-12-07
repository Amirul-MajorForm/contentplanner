import { z } from "zod";

/** Slide looks. Each is an original layout in the style of a familiar screen or object. Labels stay short. */
export const SLIDE_FORMATS = [
  { id: "notes", name: "Notes", hint: "Notes-app card: title, short lines, optional ticked items" },
  { id: "text", name: "Texts", hint: "Chat bubbles. Title is the contact; one bubble per line, start with > for replies" },
  { id: "headline", name: "Headline", hint: "Big words over the photo, small line under" },
  { id: "post", name: "Post", hint: "A social post card with the client's name" },
  { id: "checklist", name: "Checklist", hint: "Title plus ticked items" },
  { id: "quote", name: "Quote", hint: "One line, big. Title is who said it" },
  { id: "stat", name: "Big stat", hint: "Title is the number, text explains it" },
  { id: "step", name: "Step", hint: "Numbered step: title is the step, text is the detail" },
  { id: "myth", name: "Myth/fact", hint: "Title is the myth (crossed out), text is the fact" },
  { id: "poll", name: "Poll", hint: "Title is the question, items are the options" },
  { id: "search", name: "Search", hint: "Title is what people type, items are suggestions" },
  { id: "comment", name: "Comment", hint: "Reply-to-comment sticker: title is the username, text is the comment" },
  { id: "alerts", name: "Alerts", hint: "Lock-screen notifications: title is the sender, one per line" },
  { id: "sticky", name: "Sticky", hint: "Handwritten sticky note" },
  { id: "print", name: "Print", hint: "Photo print with a handwritten caption" },
  { id: "email", name: "Email", hint: "Title is the subject, text is the email" },
  { id: "receipt", name: "Receipt", hint: "Items as 'thing - value' lines, text is the total" },
  { id: "captions", name: "Captions", hint: "On-screen video captions, one box per line" },
  { id: "editorial", name: "Editorial", hint: "Magazine style: serif headline, standfirst, first item is the kicker" },
] as const;
export type SlideFormat = (typeof SLIDE_FORMATS)[number]["id"];
export const FORMAT_IDS = SLIDE_FORMATS.map((f) => f.id) as [SlideFormat, ...SlideFormat[]];

export const FONTS = [
  { id: "sans", name: "Sans" },
  { id: "display", name: "Display" },
  { id: "serif", name: "Serif" },
  { id: "hand", name: "Hand" },
  { id: "mono", name: "Mono" },
] as const;
export type FontId = (typeof FONTS)[number]["id"];

/** Per-slide look. Every field is optional; missing means the format's default. */
export type SlideStyle = {
  font?: FontId;
  titleSize?: number; // 0.5 to 1.8
  bodySize?: number;
  titleWeight?: number; // 300 to 900
  bodyWeight?: number;
  titleItalic?: boolean;
  bodyItalic?: boolean;
  boxWidth?: number; // 0.5 to 1 of the slide
  position?: "top" | "middle" | "bottom";
  align?: "left" | "center";
  photoZoom?: number; // 1 to 3
  photoX?: number; // 0 to 100
  photoY?: number;
};
export const SlideStyleZ = z
  .object({
    font: z.enum(["sans", "display", "serif", "hand", "mono"]),
    titleSize: z.number().min(0.5).max(1.8),
    bodySize: z.number().min(0.5).max(1.8),
    titleWeight: z.number().int().min(300).max(900),
    bodyWeight: z.number().int().min(300).max(900),
    titleItalic: z.boolean(),
    bodyItalic: z.boolean(),
    boxWidth: z.number().min(0.5).max(1),
    position: z.enum(["top", "middle", "bottom"]),
    align: z.enum(["left", "center"]),
    photoZoom: z.number().min(1).max(3),
    photoX: z.number().min(0).max(100),
    photoY: z.number().min(0).max(100),
  })
  .partial();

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
  style?: SlideStyle;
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
  style: SlideStyleZ.optional(),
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
Formats (what goes in title, body and items):
- notes: notes-app card. title, short lines in body, optional ticked items.
- text: chat. title is the contact name; body has one bubble per line, start a line with > for the other side.
- headline: big words in title, one small line in body.
- post: a short social post in body.
- checklist: title plus 3 to 6 items.
- quote: one line in body, who said it in title (only real quotes from the brief).
- stat: title is the number or short figure, body explains it (only real figures from the brief or evidence).
- step: title is the step, body is the detail; numbering is automatic.
- myth: title is the myth (shown crossed out), body is the fact.
- poll: title is the question, items are 2 to 4 options.
- search: title is what someone types into a search bar, items are 3 to 4 autocomplete suggestions.
- comment: title is a commenter's username, body is their comment, as if replying to it.
- alerts: lock-screen notifications. title is the sender, one notification per body line.
- sticky: a handwritten sticky note; body is a few words.
- print: a photo print; body is a short handwritten caption.
- email: title is the subject line, body is the email.
- receipt: title is the shop or heading, items are "thing - value" lines, body is the total line.
- captions: on-screen video captions; body has 1 to 3 short lines.
- editorial: magazine look. title is the headline, body is the standfirst, first item is a short kicker.
Keep words few. Use *word* to highlight a word, ~word~ to cross one out, **word** for bold and _word_ for italic, all sparingly. Never invent testimonials, results or quotes; quotes must come from the brief or the client's own material, otherwise use a notes or headline slide.`;

export type Mark = "hi" | "strike" | "bold" | "italic";
/** Turn **bold**, *highlight*, ~strike~ and _italic_ into marked segments. */
export function parseMarks(text: string): { t: string; mark?: Mark }[] {
  const out: { t: string; mark?: Mark }[] = [];
  const re = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|~([^~\n]+)~|(?<![A-Za-z0-9])_([^_\n]+)_(?![A-Za-z0-9])/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > last) out.push({ t: text.slice(last, m.index) });
    out.push(
      m[1] != null ? { t: m[1], mark: "bold" } : m[2] != null ? { t: m[2], mark: "hi" } : m[3] != null ? { t: m[3], mark: "strike" } : { t: m[4], mark: "italic" },
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ t: text.slice(last) });
  return out;
}
