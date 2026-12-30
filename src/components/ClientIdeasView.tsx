"use client";

import Link from "next/link";
import type { IdeaListItem } from "@/lib/ideas";
import { FORMAT_LABEL, platformsText } from "@/lib/constants";
import { fmtAge, fmtDay } from "@/lib/dates";
import { PageHeader } from "./PageHeader";
import { Icon } from "./Icon";
import { useShell } from "./Shell";
import { TagPicker } from "./TagPicker";

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/** A client login's view of Ideas: what MajorForm has shared, grouped by what needs their call. */
export function ClientIdeasView({ clientId, clientName, ideas }: { clientId: string; clientName: string; ideas: IdeaListItem[] }) {
  const { openCapture } = useShell();
  const groups = [
    { label: "Your briefs", items: ideas.filter((i) => i.fromClient) },
    { label: "For your action", items: ideas.filter((i) => !i.fromClient && !i.clientDecision) },
    { label: "You asked for changes", items: ideas.filter((i) => !i.fromClient && i.clientDecision === "changes_requested") },
    { label: "Approved", items: ideas.filter((i) => !i.fromClient && i.clientDecision === "approved") },
  ].filter((g) => g.items.length);

  return (
    <>
      <PageHeader
        title="Ideas"
        sub={`${clientName} · briefs you've sent and ideas MajorForm has shared`}
        action={
          <button type="button" className="btn btn-primary" onClick={openCapture}>
            <Icon name="plus" size={15} /> Send a brief
          </button>
        }
      />
      <div className="content content-narrow">
        {groups.length === 0 && (
          <div className="card empty">Nothing here yet. Send a brief, or check back when MajorForm shares ideas with you.</div>
        )}
        {groups.map((g) => (
          <section key={g.label} className="stack" style={{ gap: 10 }}>
            <h2 className="group-label" style={{ margin: "4px 0 0" }}>
              {g.label} <span className="muted">{g.items.length}</span>
            </h2>
            <div className="idea-list">
              {g.items.map((i) => (
                <div key={i.id} className="idea-row">
                  <div className="top">
                    {i.formats.map((f) => (
                      <span key={f} className="pill pill-accent">{FORMAT_LABEL[f]}</span>
                    ))}
                    <TagPicker ideaId={i.id} tags={i.tags} />
                    <span className="plat">{platformsText(i.platforms)}</span>
                    {i.fromClient ? (
                      <span className={`pill ${i.stage === "posted" ? "pill-setup" : "pill-live"}`}>{i.stage === "posted" ? "Posted" : "Approved"}</span>
                    ) : i.clientDecision === "approved" ? (
                      <span className="pill pill-live">Approved</span>
                    ) : i.clientDecision === "changes_requested" ? (
                      <span className="pill pill-paused">Changes requested</span>
                    ) : (
                      <span className="pill pill-scheduled">For your action</span>
                    )}
                  </div>
                  <Link href={`/c/${clientId}/ideas/${i.id}`} className="title idea-link" title={i.title}>
                    {i.title}
                  </Link>
                  {i.hook && <div className="meta" style={{ color: "var(--text)" }}>{i.hook}</div>}
                  <div className="meta">
                    {[
                      i.fromClient ? `Sent ${fmtAge(i.createdAt)}` : `Shared ${fmtAge(i.createdAt)}`,
                      i.dueDate ? `Due ${fmtDay(i.dueDate)}` : null,
                      i.shootDate ? `Shoot ${fmtDay(i.shootDate)}` : null,
                      i.comments ? plural(i.comments, "comment") : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
