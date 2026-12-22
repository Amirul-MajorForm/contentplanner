"use client";

import Link from "next/link";
import type { Format, Stage } from "@prisma/client";
import { FORMAT_LABEL } from "@/lib/constants";
import { daysFromToday, fmtAge, fmtDay } from "@/lib/dates";
import { Icon } from "./Icon";
import { useShell } from "./Shell";

type IdeaItem = { id: string; title: string; format: Format; hook: string | null; at: string; comments: number };
type EditItem = { id: string; title: string; version: number; thumbUrl: string | null; openComments: number; at: string };
type BriefItem = { id: string; title: string; stage: Stage; dueDate: string | null; at: string };
type ShootItem = { id: string; title: string; date: string; location: string | null };

/** "Just now" reads oddly mid-sentence. */
const age = (d: string) => fmtAge(d).replace(/^Just now$/, "just now");
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const when = (d: string) => {
  const n = daysFromToday(d) ?? 0;
  return n === 0 ? "Today" : n === 1 ? "Tomorrow" : n < 7 ? `In ${n} days` : fmtDay(d);
};

export function ClientHome({
  clientId,
  firstName,
  ideas,
  edits,
  briefs,
  shoots,
}: {
  clientId: string;
  firstName: string;
  ideas: IdeaItem[];
  edits: EditItem[];
  briefs: BriefItem[];
  shoots: ShootItem[];
}) {
  const { openCapture, openDrawer, client } = useShell();
  const editOnly = !!client.editOnly;
  const base = `/c/${clientId}`;
  const pending = ideas.length + edits.length;
  const summary =
    pending === 0
      ? "You're all caught up. Nothing needs you right now."
      : `${[edits.length && plural(edits.length, "edit") + " to review", ideas.length && plural(ideas.length, "idea") + " to approve"].filter(Boolean).join(" and ")}.`;

  return (
    <div className="content content-narrow home">
      <header className="home-hero">
        <button type="button" className="icon-btn alt only-mobile home-menu" onClick={openDrawer} aria-label="Open menu">
          <Icon name="menu" size={20} />
        </button>
        <div>
          <h1>Hi {firstName}!</h1>
          <p>{summary}</p>
        </div>
        <button type="button" className="btn btn-primary" data-tour="brief" onClick={openCapture}>
          <Icon name="plus" size={15} /> Send a brief
        </button>
      </header>

      <div className="home-stats" data-tour="stats">
        <Link href={`${base}/edits`} className={`home-stat${edits.length ? " due" : ""}`}>
          <b>{edits.length}</b>
          <span>Edits to review</span>
        </Link>
        <Link href={base} className={`home-stat${ideas.length ? " due" : ""}`}>
          <b>{ideas.length}</b>
          <span>Ideas for your action</span>
        </Link>
        {editOnly ? (
          <Link href={base} className="home-stat">
            <b>{briefs.length}</b>
            <span>Briefs in progress</span>
          </Link>
        ) : (
          <Link href={`${base}/shoots`} className="home-stat">
            <b>{shoots.length}</b>
            <span>Upcoming shoots</span>
          </Link>
        )}
      </div>

      {edits.length > 0 && (
        <section className="home-sec">
          <h2>
            Edits to review <span className="muted">{edits.length}</span>
          </h2>
          <div className="home-list">
            {edits.map((e) => (
              <Link key={e.id} href={`${base}/edits/${e.id}`} className="home-row">
                <span className="home-thumb">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {e.thumbUrl ? <img src={e.thumbUrl} alt="" /> : <Icon name="video" size={18} />}
                </span>
                <span className="home-body">
                  <b>{e.title}</b>
                  <span className="meta">
                    Version {e.version} · updated {age(e.at)}
                    {e.openComments ? ` · ${plural(e.openComments, "open comment")}` : ""}
                  </span>
                </span>
                <span className="home-go">
                  Review <Icon name="next" size={14} />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {ideas.length > 0 && (
        <section className="home-sec">
          <h2>
            Ideas for your action <span className="muted">{ideas.length}</span>
          </h2>
          <div className="home-list">
            {ideas.map((i) => (
              <Link key={i.id} href={`${base}/ideas/${i.id}`} className="home-row">
                <span className="home-thumb">
                  <Icon name="bulb" size={18} />
                </span>
                <span className="home-body">
                  <b>{i.title}</b>
                  <span className="meta">
                    {FORMAT_LABEL[i.format]} · shared {age(i.at)}
                    {i.comments ? ` · ${plural(i.comments, "comment")}` : ""}
                  </span>
                  {i.hook && <span className="home-hook">{i.hook}</span>}
                </span>
                <span className="home-go">
                  Approve or comment <Icon name="next" size={14} />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {pending === 0 && (
        <div className="card home-clear">
          <Icon name="check" size={20} />
          <span>Nothing waiting on you. We&apos;ll let you know when there&apos;s something to review.</span>
        </div>
      )}

      {(shoots.length > 0 || briefs.length > 0) && (
        <div className="home-grid">
          {!editOnly && shoots.length > 0 && (
            <section className="home-sec">
              <h2>Coming up</h2>
              <div className="home-list">
                {shoots.map((s) => (
                  <Link key={s.id} href={`${base}/ideas/${s.id}?tab=shots`} className="home-row compact">
                    <span className="home-date">
                      <b>{new Date(s.date).getDate()}</b>
                      <span>{new Date(s.date).toLocaleString("en-GB", { month: "short" })}</span>
                    </span>
                    <span className="home-body">
                      <b>{s.title}</b>
                      <span className="meta">
                        Shoot {when(s.date).toLowerCase().startsWith("in") ? when(s.date).toLowerCase() : when(s.date)}
                        {s.location ? ` · ${s.location}` : ""}
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}
          {briefs.length > 0 && (
            <section className="home-sec">
              <h2>Your briefs</h2>
              <div className="home-list">
                {briefs.map((b) => (
                  <Link key={b.id} href={`${base}/ideas/${b.id}`} className="home-row compact">
                    <span className="home-body">
                      <b>{b.title}</b>
                      <span className="meta">
                        {b.stage === "idea" ? "Brief sent" : "In progress"} · sent {age(b.at)}
                        {b.dueDate ? ` · due ${fmtDay(b.dueDate)}` : ""}
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
