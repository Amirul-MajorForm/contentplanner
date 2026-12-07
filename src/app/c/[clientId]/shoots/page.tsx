import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/PageHeader";
import { DASH, FORMAT_LABEL, platformsText } from "@/lib/constants";
import { daysFromToday, fmtDay } from "@/lib/dates";

export const metadata = { title: "Shoots" };

export default async function ShootsPage({ params }: { params: Promise<{ clientId: string }> }) {
  const user = await requireUser();
  const { clientId } = await params;
  const [client, ideas] = await Promise.all([
    db.client.findUnique({ where: { id: clientId }, select: { name: true } }),
    db.idea.findMany({
      where: { clientId, stage: "confirmed", ...(user.isTeam ? {} : { sharedWithClient: true }) },
      orderBy: [{ shootDate: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
      include: { owner: { select: { name: true } }, _count: { select: { shots: true } } },
    }),
  ]);
  const shots = await db.shot.groupBy({
    by: ["ideaId"],
    where: { ideaId: { in: ideas.map((i) => i.id) }, done: true },
    _count: true,
  });
  const done = Object.fromEntries(shots.map((s) => [s.ideaId, s._count]));

  const upcoming = ideas.filter((i) => i.shootDate && (daysFromToday(i.shootDate) ?? 0) >= 0);
  const undated = ideas.filter((i) => !i.shootDate);
  const past = ideas.filter((i) => i.shootDate && (daysFromToday(i.shootDate) ?? 0) < 0);
  const groups = [
    { label: "Upcoming shoots", items: upcoming },
    { label: "No shoot date yet", items: undated },
    { label: "Shot, not posted", items: past },
  ].filter((g) => g.items.length);

  return (
    <>
      <PageHeader title="Shoots" sub={`${client?.name ?? DASH} · confirmed ideas by shoot date`} />
      <div className="content content-narrow">
        {groups.length === 0 && (
          <div className="card empty">
            {user.isTeam
              ? "No confirmed ideas yet. Confirm an idea to plan its shoot."
              : "No shoots planned yet. Approved ideas show up here with their shoot dates and shotlists."}
          </div>
        )}
        {groups.map((g) => (
          <section key={g.label} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 className="group-label" style={{ margin: "4px 0 0" }}>
              {g.label}
            </h2>
            <div className="idea-list">
              {g.items.map((i) => (
                <Link key={i.id} href={`/c/${clientId}/ideas/${i.id}?tab=shots`} className="idea-row" title={i.title}>
                  <div className="top">
                    <span className="pill pill-accent">{FORMAT_LABEL[i.format]}</span>
                    <span className="plat">{platformsText(i.platforms)}</span>
                    <span className="tag">{i.shootDate ? fmtDay(i.shootDate) : DASH}</span>
                  </div>
                  <div className="title">{i.title}</div>
                  <div className="meta">
                    {[
                      ...(user.isTeam ? [i.owner?.name ?? "No owner"] : []),
                      i.shootLocation ?? "No location",
                      i._count.shots ? `${done[i.id] ?? 0} of ${i._count.shots} shots done` : "No shotlist yet",
                    ].join(" · ")}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
