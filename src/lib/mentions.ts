/**
 * @-mentions in comments. A tag is stored in the comment text as `@[Name](userId)`, so the name
 * still reads if the person is renamed or removed, and is shown as a highlighted "@Name".
 */

export type MentionPerson = { id: string; name: string; isClient: boolean };

const TOKEN = /@\[([^\]\n]{1,80})\]\(([a-z0-9]{8,40})\)/g;

export type MentionPart = { text: string } | { name: string; id: string };

/** Split stored comment text into plain text and mentions. */
export function parseMentions(body: string): MentionPart[] {
  const out: MentionPart[] = [];
  let last = 0;
  for (const m of body.matchAll(TOKEN)) {
    if (m.index > last) out.push({ text: body.slice(last, m.index) });
    out.push({ name: m[1], id: m[2] });
    last = m.index + m[0].length;
  }
  if (last < body.length) out.push({ text: body.slice(last) });
  return out;
}

/** The comment as plain text ("@Name"), for previews and AI prompts. */
export const plainMentions = (body: string) => body.replace(TOKEN, "@$1");

/** Ids of everyone tagged in stored comment text. */
export const mentionedIds = (body: string) => [...new Set([...body.matchAll(TOKEN)].map((m) => m[2]))];

/**
 * Turn what was typed ("Thanks @Aisha Rahman") into stored text, for the people picked from the list.
 * Longer names go first so "@Ann Lee" isn't caught by "@Ann".
 */
export function encodeMentions(typed: string, picked: MentionPerson[]): string {
  let s = typed;
  const seen = new Set<string>();
  for (const p of [...picked].sort((a, b) => b.name.length - a.name.length)) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    const safe = p.name.replace(/[\]\n]/g, "");
    const re = new RegExp(`@${p.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\w])`, "g");
    s = s.replace(re, `@[${safe}](${p.id})`);
  }
  return s;
}
