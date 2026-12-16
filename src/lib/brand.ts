import { z } from "zod";

export type BrandColor = { name: string; hex: string; role: string };
export type BrandFont = { name: string; role: string; url: string; note: string };
export type BrandVoice = { tone: string; weSay: string; weAvoid: string; sample: string };

export const COLOR_ROLES = ["Primary", "Secondary", "Accent", "Background", "Text"] as const;
export const FONT_ROLES = ["Headings", "Body", "Accent", "Captions"] as const;

const hex = z
  .string()
  .trim()
  .transform((v) => (v.startsWith("#") ? v : `#${v}`).toUpperCase())
  .pipe(z.string().regex(/^#([0-9A-F]{3}|[0-9A-F]{6})$/, "Colours need a hex code like #E4572E"));

export const BrandColorZ = z.object({ name: z.string().trim().max(60), hex, role: z.string().trim().max(30) });
export const BrandFontZ = z.object({
  name: z.string().trim().min(1, "Give the font a name").max(80),
  role: z.string().trim().max(30),
  url: z.string().trim().max(2000),
  note: z.string().trim().max(300),
});
export const BrandVoiceZ = z.object({
  tone: z.string().trim().max(600),
  weSay: z.string().trim().max(1500),
  weAvoid: z.string().trim().max(1500),
  sample: z.string().trim().max(1500),
});
export const BrandKitPatchZ = z
  .object({
    colors: z.array(BrandColorZ).max(16),
    fonts: z.array(BrandFontZ).max(8),
    voice: BrandVoiceZ,
    imagery: z.string().trim().max(2000),
    guideUrl: z.string().trim().max(2000),
    notes: z.string().trim().max(2000),
  })
  .partial();
export type BrandKitPatch = z.infer<typeof BrandKitPatchZ>;

export const emptyVoice: BrandVoice = { tone: "", weSay: "", weAvoid: "", sample: "" };

type KitLike = { colors: unknown; fonts: unknown; voice: unknown; imagery: string | null; notes: string | null } | null | undefined;

/** The brand kit as plain text for Claude. Empty string when there's nothing useful. */
export function brandContext(kit: KitLike) {
  if (!kit) return "";
  const colors = (kit.colors ?? []) as BrandColor[];
  const fonts = (kit.fonts ?? []) as BrandFont[];
  const v = { ...emptyVoice, ...((kit.voice ?? {}) as Partial<BrandVoice>) };
  const out: string[] = [];
  if (v.tone) out.push(`Tone of voice: ${v.tone}`);
  if (v.weSay) out.push(`Words and phrases the brand uses:\n${v.weSay}`);
  if (v.weAvoid) out.push(`Words, topics and styles the brand avoids (treat as hard rules):\n${v.weAvoid}`);
  if (v.sample) out.push(`A line that sounds like the brand:\n${v.sample}`);
  if (colors.length) out.push(`Colours: ${colors.map((c) => `${c.name || c.role || "colour"} ${c.hex}${c.role && c.name ? ` (${c.role})` : ""}`).join(", ")}`);
  if (fonts.length) out.push(`Fonts: ${fonts.map((f) => `${f.name}${f.role ? ` for ${f.role.toLowerCase()}` : ""}`).join(", ")}`);
  if (kit.imagery) out.push(`Photography and imagery: ${kit.imagery}`);
  if (kit.notes) out.push(`Other brand notes: ${kit.notes}`);
  if (!out.length) return "";
  return `\n## Brand kit (agreed with the client; follow the voice rules in all copy)\n${out.join("\n")}`;
}
