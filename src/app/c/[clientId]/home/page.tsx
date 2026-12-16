import { notFound } from "next/navigation";
import { canSeeClient, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { listIdeas } from "@/lib/ideas";
import { listEdits } from "@/lib/edits";
import { daysFromToday } from "@/lib/dates";
import { ClientHome } from "@/components/ClientHome";

export const metadata = { title: "Home" };

/** A client login's landing page: what's waiting on them, then what's coming up. */
export default async function HomePage({ params }: { params: Promise<{ clientId: string }> }) {
  const user = await requireUser();
  const { clientId } = await params;
  if (!canSeeClient(user, clientId)) notFound();
  const [client, ideas, edits, shoots] = await Promise.all([
    db.client.findUnique({ where: { id: clientId }, select: { name: true } }),
    listIdeas(clientId, true),
    listEdits(clientId, undefined, true),
    db.idea.findMany({
      where: { clientId, stage: "confirmed", sharedWithClient: true, shootDate: { not: null } },
      orderBy: { shootDate: "asc" },
      select: { id: true, title: true, shootDate: true, shootLocation: true },
    }),
  ]);
  if (!client) notFound();

  return (
    <ClientHome
      clientId={clientId}
      firstName={user.name.trim().split(/\s+/)[0] || client.name}
      ideas={ideas
        .filter((i) => !i.fromClient && !i.clientDecision && i.stage !== "archived")
        .map((i) => ({ id: i.id, title: i.title, format: i.format, hook: i.hook, at: i.createdAt, comments: i.comments }))}
      edits={edits
        .filter((e) => e.status === "in_review")
        .map((e) => ({ id: e.id, title: e.title, version: e.version, thumbUrl: e.thumbUrl, openComments: e.openComments, at: e.updatedAt.toISOString() }))}
      briefs={ideas
        .filter((i) => i.fromClient && i.stage !== "posted" && i.stage !== "archived")
        .map((i) => ({ id: i.id, title: i.title, stage: i.stage, dueDate: i.dueDate, at: i.createdAt }))}
      shoots={shoots
        .filter((s) => (daysFromToday(s.shootDate!.toISOString()) ?? -1) >= 0)
        .slice(0, 5)
        .map((s) => ({ id: s.id, title: s.title, date: s.shootDate!.toISOString(), location: s.shootLocation }))}
    />
  );
}
