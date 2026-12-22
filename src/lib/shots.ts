/** Columns a client can edit, and the ones whose changes are kept as history. */
export const TRACKED_FIELDS = ["title", "notes", "refUrl", "comments"] as const;
export type TrackedField = (typeof TRACKED_FIELDS)[number];
export const TRACKED_LABEL: Record<TrackedField, string> = { title: "Shot", notes: "VO", refUrl: "Reference", comments: "Comments" };
export type ShotChangeItem = { field: TrackedField; before: string | null; after: string | null; by: string; isClient: boolean; at: string };

/** Text columns a shotlist paste can fill, in table order (what a tab moves you through). */
export const PASTE_FIELDS = ["title", "shotType", "location", "notes", "refUrl", "comments"] as const;
export type PasteField = (typeof PASTE_FIELDS)[number];
export type PasteRow = Partial<Record<PasteField, string>>;

const stripMarker = (s: string) => s.replace(/^\s*(?:[-*•]|\d{1,3}[.)])\s+/, "").trim();
const unquote = (s: string) => (/^".*"$/s.test(s) ? s.slice(1, -1).replace(/""/g, '"') : s);

/**
 * Turns pasted text into rows. Tab-separated text (copied from a spreadsheet) keeps its columns,
 * starting from the column it was pasted into. Plain text becomes one row per paragraph, or one
 * per line when there are no blank lines. Bullets and "1." numbering are dropped.
 */
export function parsePaste(text: string, startField: PasteField): PasteRow[] {
  const t = text.replace(/\r\n?/g, "\n").replace(/ /g, " ").trim();
  if (!t) return [];
  const from = PASTE_FIELDS.indexOf(startField);
  if (t.includes("\t")) {
    return t
      .split("\n")
      .filter((l) => l.trim())
      .map((l) => {
        const row: PasteRow = {};
        l.split("\t").forEach((cell, j) => {
          const f = PASTE_FIELDS[from + j];
          if (f) row[f] = unquote(cell.trim()).trim();
        });
        return row;
      });
  }
  const parts = /\n\s*\n/.test(t) ? t.split(/\n\s*\n/).map((p) => p.replace(/\s*\n\s*/g, " ")) : t.split("\n");
  return parts.map(stripMarker).filter(Boolean).map((v) => ({ [startField]: v }));
}

/**
 * A shot list typed or pasted into a brief. One shot per line (or paragraph); a
 * spreadsheet paste reads its columns as shot, VO, reference, comments, the order a
 * client would naturally write them.
 */
export function parseBriefShots(text: string): PasteRow[] {
  const t = text.replace(/\r\n?/g, "\n").trim();
  if (!t.includes("\t")) return parsePaste(t, "title");
  const cols = ["title", "notes", "refUrl", "comments"] as const;
  return t
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => {
      const row: PasteRow = {};
      l.split("\t").forEach((cell, j) => {
        if (cols[j]) row[cols[j]] = unquote(cell.trim()).trim();
      });
      return row;
    });
}

/** True when a paste should spread over several rows rather than go into one cell. */
export const isMultiPaste = (text: string) => parsePaste(text, "title").length > 1 || text.includes("\t");
