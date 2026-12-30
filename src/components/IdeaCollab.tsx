"use client";

import { useOptimistic, useRef, useState } from "react";
import { addIdeaComment, decideIdea, deleteIdeaComment, setIdeaShared } from "@/app/idea-actions";
import { fmtAge, fmtDay, fmtStamp } from "@/lib/dates";
import { Avatar } from "./Avatar";
import { MentionBox, MentionText, type MentionBoxHandle } from "./Mentions";
import type { MentionPerson } from "@/lib/mentions";
import { Icon } from "./Icon";
import { useRun } from "./strategy/common";
import type { DetailIdea } from "./IdeaDetailView";

export type IdeaComment = {
  id: string;
  parentId: string | null;
  body: string;
  internal: boolean;
  createdAt: string;
  user: { id: string; name: string; avatarColor: string | null; avatarIcon: string | null; isClient: boolean };
};

const decided = (idea: DetailIdea) =>
  idea.clientDecidedAt ? ` · ${idea.clientDecidedBy ?? "Client"}, ${fmtDay(idea.clientDecidedAt)}` : "";

/** Team: share an idea with the client and see where their decision stands. */
export function ShareCard({ idea }: { idea: DetailIdea }) {
  const run = useRun();
  const [shared, setShared] = useOptimistic(idea.sharedWithClient);
  return (
    <div className="card card-pad stack" style={{ gap: 10 }}>
      <label className="share-toggle">
        <input
          type="checkbox"
          checked={shared}
          disabled={run.pending}
          onChange={(e) => {
            const on = e.target.checked;
            run.run(async () => {
              setShared(on);
              return setIdeaShared(idea.id, on);
            }, undefined, on ? "Shared with the client" : "No longer shared");
          }}
        />
        <span>
          <strong>Share with client</strong>
          <span className="note">
            Their logins see the hook, key message, CTA, references, dates, shotlist and edits, and can comment and approve.
            Notes, owner and team-only comments stay hidden.
          </span>
        </span>
      </label>
      {idea.sharedWithClient && (
        <div className="row" style={{ justifyContent: "space-between" }}>
          {idea.clientDecision === "approved" ? (
            <span className="pill pill-live">Client approved{decided(idea)}</span>
          ) : idea.clientDecision === "changes_requested" ? (
            <span className="pill pill-paused">Client asked for changes{decided(idea)}</span>
          ) : (
            <span className="pill pill-scheduled">Waiting for the client</span>
          )}
          {idea.clientDecision && (
            <button type="button" className="btn-link" disabled={run.pending} onClick={() => run.run(() => decideIdea(idea.id, null), undefined, "Sent back to the client for a decision")}>
              Ask again
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Client: approve the idea or ask for changes. */
export function DecisionCard({ idea }: { idea: DetailIdea }) {
  const run = useRun();
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  return (
    <div className={`card card-pad stack decision ${idea.clientDecision ?? "open"}`} style={{ gap: 10 }}>
      {idea.clientDecision === "approved" ? (
        <strong>You approved this idea{idea.clientDecidedAt ? ` on ${fmtDay(idea.clientDecidedAt)}` : ""}.</strong>
      ) : idea.clientDecision === "changes_requested" ? (
        <strong>You asked for changes. MajorForm will update the idea and ask you again.</strong>
      ) : (
        <strong>Does this idea work for you?</strong>
      )}
      {asking ? (
        <form
          className="stack"
          style={{ gap: 8 }}
          onSubmit={(e) => {
            e.preventDefault();
            run.run(() => decideIdea(idea.id, "changes_requested", note), () => {
              setAsking(false);
              setNote("");
            }, "Thanks. MajorForm will take a look.");
          }}
        >
          <label className="label" htmlFor="change-note">What would you like changed?</label>
          <textarea id="change-note" className="textarea" rows={3} autoFocus value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="row">
            <button type="submit" className="btn btn-primary" disabled={run.pending || !note.trim()}>Send</button>
            <button type="button" className="btn" onClick={() => setAsking(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="row">
          {idea.clientDecision !== "approved" && (
            <button type="button" className="btn btn-primary" disabled={run.pending} onClick={() => run.run(() => decideIdea(idea.id, "approved"), () => navigator.vibrate?.(10), "Approved. Thank you!")}>
              <Icon name="check" /> Approve idea
            </button>
          )}
          {idea.clientDecision !== "changes_requested" && (
            <button type="button" className="btn" onClick={() => setAsking(true)}>
              Request changes
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** What a brief asked for: request type, size, deadline, raw files and the must-haves. */
export function BriefDetails({ idea }: { idea: DetailIdea }) {
  const b = idea.brief ?? {};
  if (!idea.requestType && !idea.dueDate && !idea.aspect && !Object.keys(b).length) return null;
  const rows: [string, React.ReactNode][] = [
    ["Objective", b.objective],
    ["Must include", b.mustInclude],
    ["On-screen text", b.onScreenText],
    ["Music and tone", b.music],
    ["Avoid", b.avoid],
  ];
  return (
    <div className="card brief-list brief-details">
      <div className="brief-head">
        <span className={`pill ${idea.requestType === "edit" ? "pill-paused" : "pill-accent"}`}>
          {idea.requestType === "edit" ? "Edit from client footage" : "New idea"}
        </span>
        {idea.fromClient && <span className="note">Brief from the client</span>}
        <span className="brief-facts">
          {[idea.aspect, idea.dueDate ? `Due ${fmtDay(idea.dueDate)}` : null].filter(Boolean).join(" · ")}
        </span>
      </div>
      {b.rawLinks && b.rawLinks.length > 0 && (
        <div className="brief-item">
          <span className="label">Raw files and footage</span>
          <div className="ref-list">
            {b.rawLinks.map((u) => (
              <div key={u} className="ref-row">
                <Icon name="link" size={15} />
                <a href={u} target="_blank" rel="noopener noreferrer">{u.replace(/^https?:\/\/(www\.)?/, "")}</a>
              </div>
            ))}
          </div>
        </div>
      )}
      {rows
        .filter(([, v]) => v)
        .map(([label, value]) => (
          <div key={label} className="brief-item">
            <span className="label">{label}</span>
            <div className="read-value pre-wrap">{value}</div>
          </div>
        ))}
      {idea.notes && (
        <div className="brief-item">
          <span className="label">Anything else</span>
          <div className="read-value pre-wrap">{idea.notes}</div>
        </div>
      )}
    </div>
  );
}

/** Comments on an idea: threads with replies and @-tags, like the video review. Team can mark a thread team-only. */
export function IdeaComments({
  ideaId,
  comments,
  viewer,
  shared,
  people,
}: {
  ideaId: string;
  comments: IdeaComment[];
  viewer: { id: string; isTeam: boolean };
  shared: boolean;
  people: MentionPerson[];
}) {
  const [typed, setTyped] = useState("");
  const [internal, setInternal] = useState(false);
  const box = useRef<MentionBoxHandle>(null);
  const post = useRun();
  // Before an idea is shared, team discussion stays team-only so sharing later doesn't reveal it.
  const teamOnly = internal || (viewer.isTeam && !shared);
  const taggable = teamOnly ? people.filter((p) => !p.isClient) : people;
  const submit = () => {
    const body = box.current?.value().trim();
    if (!body) return;
    post.run(() => addIdeaComment(ideaId, { body, internal: teamOnly }), () => {
      box.current?.clear();
      setInternal(false);
    });
  };

  const threads = comments.filter((c) => !c.parentId);
  const replies: Record<string, IdeaComment[]> = {};
  for (const c of comments) if (c.parentId) (replies[c.parentId] ??= []).push(c);

  return (
    <section className="card idea-comments" aria-label="Comments">
      <h2 className="ic-head">
        Comments <span className="muted">{comments.length}</span>
      </h2>
      <div className="ic-list">
        {threads.length === 0 && <div className="note" style={{ padding: "4px 0 8px" }}>No comments yet.</div>}
        {threads.map((c) => (
          <IdeaThread key={c.id} c={c} replies={replies[c.id] ?? []} ideaId={ideaId} viewer={viewer} people={c.internal ? people.filter((p) => !p.isClient) : people} />
        ))}
      </div>
      <form
        className="composer"
        style={{ borderBottom: 0, borderTop: "1px solid var(--border)" }}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="sr-only" htmlFor="idea-comment">New comment</label>
        <MentionBox
          ref={box}
          id="idea-comment"
          people={taggable}
          onTextChange={setTyped}
          onSubmit={submit}
          placeholder={teamOnly && viewer.isTeam && shared ? "Team-only note (the client won't see this)… Type @ to tag someone" : viewer.isTeam && shared ? "Comment (the client can see this)… Type @ to tag someone" : "Leave a comment… Type @ to tag someone"}
        />
        <div className="row">
          {viewer.isTeam && !shared && <span className="note">Not shared, so comments here are team only.</span>}
          {viewer.isTeam && shared && (
            <label className="pin">
              <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Team only
            </label>
          )}
          <button type="submit" className="btn btn-primary" style={{ marginLeft: "auto" }} disabled={post.pending || !typed.trim()}>
            {post.pending ? "Posting…" : "Comment"}
          </button>
        </div>
      </form>
    </section>
  );
}

function IdeaThread({
  c,
  replies,
  ideaId,
  viewer,
  people,
}: {
  c: IdeaComment;
  replies: IdeaComment[];
  ideaId: string;
  viewer: { id: string; isTeam: boolean };
  people: MentionPerson[];
}) {
  const [replying, setReplying] = useState(false);
  const [typed, setTyped] = useState("");
  const box = useRef<MentionBoxHandle>(null);
  const act = useRun();
  const send = () => {
    const body = box.current?.value().trim();
    if (!body) return;
    act.run(() => addIdeaComment(ideaId, { body, parentId: c.id }), () => {
      box.current?.clear();
      setReplying(false);
    });
  };
  return (
    <article id={`cmt-${c.id}`} className={`ic-thread ${c.internal ? "internal" : ""}`}>
      <IdeaCommentBody c={c} viewer={viewer} />
      {replies.map((r) => (
        <div key={r.id} id={`cmt-${r.id}`} className="ic-reply">
          <IdeaCommentBody c={r} viewer={viewer} />
        </div>
      ))}
      {replying ? (
        <form
          className="ic-reply"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <label className="sr-only" htmlFor={`ireply-${c.id}`}>Reply</label>
          <MentionBox
            ref={box}
            id={`ireply-${c.id}`}
            people={people}
            autoFocus
            onTextChange={setTyped}
            onSubmit={send}
            onEscape={() => setReplying(false)}
            placeholder={c.internal ? "Team-only reply… Type @ to tag someone" : "Reply… Type @ to tag someone"}
          />
          <div className="row" style={{ marginTop: 6 }}>
            <button type="submit" className="btn btn-primary" disabled={act.pending || !typed.trim()}>
              {act.pending ? "Replying…" : "Reply"}
            </button>
            <button type="button" className="btn" onClick={() => setReplying(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="thread-actions ic-actions">
          <button type="button" className="btn-link" onClick={() => setReplying(true)}>
            Reply{replies.length ? ` (${replies.length})` : ""}
          </button>
        </div>
      )}
    </article>
  );
}

function IdeaCommentBody({ c, viewer }: { c: IdeaComment; viewer: { id: string; isTeam: boolean } }) {
  const del = useRun();
  return (
    <div className="icmt">
      <Avatar user={c.user} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="cmt-head">
          <strong>{c.user.name}</strong>
          {c.user.isClient && viewer.isTeam && <span className="pill pill-scheduled" style={{ fontSize: 10.5 }}>Client</span>}
          {c.internal && !c.parentId && <span className="internal-tag" style={{ margin: 0 }}>Team only</span>}
          <time className="note" dateTime={c.createdAt} title={fmtAge(c.createdAt)}>{fmtStamp(c.createdAt)}</time>
          {c.user.id === viewer.id && (
            <button type="button" className="btn-link cmt-del" disabled={del.pending} onClick={() => del.run(() => deleteIdeaComment(c.id))} aria-label="Delete comment">
              <Icon name="trash" size={14} />
            </button>
          )}
        </div>
        <div className="cmt-text">
          <MentionText body={c.body} meId={viewer.id} />
        </div>
      </div>
    </div>
  );
}
