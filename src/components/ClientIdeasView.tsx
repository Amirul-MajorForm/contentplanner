"use client";

import Link from "next/link";
import type { IdeaListItem } from "@/lib/ideas";
import { FORMAT_LABEL, platformsText } from "@/lib/constants";
import { fmtAge, fmtDay } from "@/lib/dates";
import { PageHeader } from "./PageHeader";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** A client login's view of Ideas: what MajorForm has shared, grouped by what needs their call. */
export function ClientIdeasView({ clientId, clientName, ideas }: { clientId: string; clientName: string; ideas: IdeaListItem[] }) {
  const groups = [
    { label: "Waiting for your decision", items: ideas.filter((i) => !i.clientDecision) },
    { label: "You asked for changes", items: ideas.filter((i) => i.clientDecision === "changes_requested") },
    { label: "Approved", items: ideas.filter((i) => i.clientDecision === "approved") },
  ].filter((g) => g.items.length);

  return (
    <>
      <PageHeader title="Ideas" sub={`${clientName} · ideas MajorForm has shared with you`} />
      <div className="content content-narrow">
        {groups.length === 0 && (
          <div className="card empty">Nothing to review yet. Ideas appear here when MajorForm shares them with you.</div>
        )}
        {groups.map((g) => (
          <section key={g.label} className="stack" style={{ gap: 10 }}>
            <h2 className="group-label" style={{ margin: "4px 0 0" }}>
              {g.label} <span className="muted">{g.items.length}</span>
            </h2>
            <div className="idea-list">
              {g.items.map((i) => (
                <Link key={i.id} href={`/c/${clientId}/ideas/${i.id}`} className="idea-row" title={i.title}>
                  <div className="top">
                    <span className="pill pill-accent">{FORMAT_LABEL[i.format]}</span>
                    <span className="plat">{platformsText(i.platforms)}</span>
                    {i.clientDecision === "approved" ? (
                      <span className="pill pill-live">Approved</span>
                    ) : i.clientDecision === "changes_requested" ? (
                      <span className="pill pill-paused">Changes requested</span>
                    ) : (
                      <span className="pill pill-scheduled">Your call</span>
                    )}
                  </div>
                  <div className="title">{i.title}</div>
                  {i.hook && <div className="meta" style={{ color: "var(--text)" }}>{i.hook}</div>}
                  <div className="meta">
                    {[
                      `Shared ${fmtAge(i.createdAt)}`,
                      i.shootDate ? `Shoot ${fmtDay(i.shootDate)}` : null,
                      i.comments ? plural(i.comments, "comment") : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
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
