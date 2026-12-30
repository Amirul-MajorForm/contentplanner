import "server-only";
import { db } from "./db";
import { mentionPeople } from "./ideas";
import { mentionedIds, plainMentions } from "./mentions";

/**
 * After a comment is posted: notify everyone it tags, and everyone already in the thread it replies to.
 * Only people who can see the comment hear about it: client logins are left out of team-only comments
 * and of ideas or videos not shared with the client. Never fails the comment itself.
 */
export async function notifyComment(n: {
  actorId: string;
  clientId: string;
  body: string;
  internal: boolean;
  /** Whether the brand's client logins can see the idea or video at all. */
  clientCanSee: boolean;
  title: string;
  /** Where clicking the notification goes. */
  href: string;
  ideaId?: string;
  editId?: string;
  commentId: string;
  /** For a reply: who wrote the thread's comments so far. */
  threadUserIds?: (string | null)[];
}) {
  try {
    const people = await mentionPeople(n.clientId);
    const allowed = new Set(people.filter((p) => !p.isClient || (!n.internal && n.clientCanSee)).map((p) => p.id));
    allowed.delete(n.actorId);
    const tagged = mentionedIds(n.body).filter((id) => allowed.has(id));
    const replied = [...new Set(n.threadUserIds ?? [])].filter((id): id is string => !!id && allowed.has(id) && !tagged.includes(id));
    const snippet = plainMentions(n.body).replace(/\s+/g, " ").trim().slice(0, 180);
    const base = { actorId: n.actorId, clientId: n.clientId, ideaId: n.ideaId ?? null, editId: n.editId ?? null, commentId: n.commentId, title: n.title.slice(0, 200), snippet, href: n.href };
    const rows = [...tagged.map((userId) => ({ ...base, userId, type: "mention" })), ...replied.map((userId) => ({ ...base, userId, type: "reply" }))];
    if (rows.length) await db.notification.createMany({ data: rows });
  } catch (e) {
    console.error("notifyComment failed", e);
  }
}
