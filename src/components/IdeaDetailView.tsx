"use client";

import type { ShotRow } from "@/app/shot-actions";
import type { IdeaBrief } from "@/app/actions";
import { ShotList } from "./ShotList";
import type { ShotChangeItem } from "@/lib/shots";
import Link from "next/link";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import type { Format, Platform, Stage } from "@prisma/client";
import { Icon } from "./Icon";
import { Sheet } from "./Sheet";
import { useShell } from "./Shell";
import { useToast } from "./Toast";
import { DeleteIdeaSheet } from "./DeleteIdeaSheet";
import { TagPicker } from "./TagPicker";
import { EditCards, type EditCardData } from "./edits/EditsView";
import { UploadSheet } from "./edits/UploadSheet";
import { IdeaCritic } from "./IdeaCritic";
import type { Critique } from "@/lib/mcif";
import type { MentionPerson } from "@/lib/mentions";
import { BriefDetails, DecisionCard, IdeaComments, ShareCard, type IdeaComment } from "./IdeaCollab";
import {
  DASH,
  IDEA_FORMATS,
  IDEA_PLATFORMS,
  FORMAT_LABEL,
  PLATFORMS,
  STAGES,
  STAGE_LABEL,
  STAGE_TONE,
  platformsText,
} from "@/lib/constants";
import { fmtDay, toDateInput } from "@/lib/dates";
import { addRef, updateRef, removeRef, setStage, updateIdeaField, type EditableField } from "@/app/actions";
import { createCarousel } from "@/app/carousel-actions";
import { useRouter } from "next/navigation";

export type DetailIdea = {
  id: string;
  tags: string[];
  clientId: string;
  title: string;
  format: Format;
  formats: Format[];
  platforms: Platform[];
  stage: Stage;
  ownerId: string | null;
  ownerName: string | null;
  hook: string | null;
  keyMessage: string | null;
  cta: string | null;
  notes: string | null;
  shootDate: string | null;
  shootLocation: string | null;
  driveUrl: string | null;
  driveNote: string | null;
  postDate: string | null;
  refs: { id: string; url: string | null; label: string | null }[];
  shotCount: number;
  cutCount: number;
  edits: EditCardData[];
  storageOn: boolean;
  shots: ShotRow[];
  requestType: string | null;
  aspect: string | null;
  dueDate: string | null;
  brief: IdeaBrief | null;
  fromClient: boolean;
  premise: { id: string; score: number | null } | null;
  /** Team only: edit history of shotlist cells, by shot id */
  shotHistory: Record<string, ShotChangeItem[]>;
  /** Team only: the critic's last review of this idea */
  critique: Critique | null;
  critiquedAt: string | null;
  aiOn: boolean;
  sharedWithClient: boolean;
  clientDecision: "approved" | "changes_requested" | null;
  clientDecidedAt: string | null;
  clientDecidedBy: string | null;
  comments: IdeaComment[];
  carousels: { id: string; title: string; count: number }[];
};

type Tab = "brief" | "shots" | "cuts";

export function IdeaDetailView({
  idea: serverIdea,
  team,
  initialTab,
  viewer,
  people,
}: {
  idea: DetailIdea;
  team: { id: string; name: string }[];
  initialTab: Tab;
  /** Who can be @-tagged in comments. */
  people: MentionPerson[];
  /** Client logins get a read-only brief with approve / request changes. */
  viewer: { id: string; isTeam: boolean };
}) {
  const { client } = useShell();
  const toast = useToast();
  const [, start] = useTransition();
  const [idea, patch] = useOptimistic(serverIdea, (s: DetailIdea, p: Partial<DetailIdea>) => ({ ...s, ...p }));
  const [tab, setTab] = useState<Tab>(initialTab);
  const [stageSheet, setStageSheet] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const url = new URL(window.location.href);
    if (tab === "brief") url.searchParams.delete("tab");
    else url.searchParams.set("tab", tab);
    window.history.replaceState(null, "", url.pathname + url.search);
  }, [tab]);

  /** Optimistic edit: show it now, roll back with a toast if the save fails. */
  function save(p: Partial<DetailIdea>, run: () => Promise<{ ok: boolean; error?: string }>, okText?: string) {
    start(async () => {
      patch(p);
      const res = await run();
      if (!res.ok) toast(`Couldn't save: ${res.error ?? "try again"}`, "error");
      else if (okText) toast(okText);
    });
  }

  const saveField = (field: EditableField, value: string | null, p: Partial<DetailIdea>) =>
    save(p, () => updateIdeaField(idea.id, field, value));

  const changeStage = (s: Stage) => {
    setStageSheet(false);
    if (s === idea.stage) return;
    save({ stage: s }, () => setStage(idea.id, s), `Moved to ${STAGE_LABEL[s]}`);
  };

  const isTeam = viewer.isTeam;
  const backHref = isTeam ? `/c/${client.id}${idea.stage !== "idea" ? `?stage=${idea.stage}` : ""}` : `/c/${client.id}`;

  return (
    <>
      <header className="header">
        <div className="header-row" style={{ alignItems: "flex-start" }}>
          <Link href={backHref} className="icon-btn alt" aria-label="Back to ideas">
            <Icon name="back" size={20} />
          </Link>
          <div className="header-title detail-head-title">
            <h1 title={idea.title}>{idea.title}</h1>
            <div className="sub" style={{ marginTop: 4 }}>
              {isTeam ? (
                <button
                  type="button"
                  className={`pill pill-${STAGE_TONE[idea.stage]}`}
                  onClick={() => setStageSheet(true)}
                  aria-haspopup="dialog"
                  title="Change stage"
                >
                  {STAGE_LABEL[idea.stage]} <Icon name="down" size={12} />
                </button>
              ) : idea.fromClient ? (
                <span className="pill pill-paused">{idea.stage === "posted" ? "Posted" : idea.stage === "confirmed" ? "Brief received" : "Brief sent"}</span>
              ) : idea.clientDecision === "approved" ? (
                <span className="pill pill-live">Approved</span>
              ) : idea.clientDecision === "changes_requested" ? (
                <span className="pill pill-paused">Changes requested</span>
              ) : (
                <span className="pill pill-scheduled">For your action</span>
              )}
              <TagPicker ideaId={idea.id} tags={idea.tags} />
              <span>
                {idea.formats.map((f) => FORMAT_LABEL[f]).join(" + ")} · {platformsText(idea.platforms)}
                {isTeam ? ` · Owner ${idea.ownerName ?? DASH}` : ""}
              </span>
            </div>
          </div>
        </div>
        <div className="header-second">
          <div className="seg" role="tablist" aria-label="Idea sections">
            {(
              [
                ["brief", "Brief", null],
                ["shots", "Shotlist", idea.shotCount],
                ["cuts", "Edits", idea.cutCount],
              ] as const
            ).map(([id, label, n]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                aria-controls={`panel-${id}`}
                onClick={() => setTab(id)}
              >
                {label}
                {n ? <span className="count">{n}</span> : null}
              </button>
            ))}
          </div>
        </div>
      </header>

      <div className={`content ${tab === "shots" ? "content-shots" : "content-narrow"}`}>
        {tab === "brief" && !isTeam && (
          <div id="panel-brief" role="tabpanel" style={{ display: "contents" }}>
            {!idea.fromClient && <DecisionCard idea={idea} />}
            <BriefDetails idea={idea} />
          </div>
        )}
        {tab === "brief" && isTeam && (
          <div id="panel-brief" role="tabpanel" style={{ display: "contents" }}>
            <BriefDetails idea={idea} />
            {!idea.fromClient && <ShareCard idea={idea} />}
            <IdeaCritic ideaId={idea.id} critique={idea.critique} at={idea.critiquedAt} aiOn={idea.aiOn} />
            {idea.premise && (
              <div className="banner info">
                From the strategy premise board{idea.premise.score != null ? ` · critic ${idea.premise.score}/50` : ""}
                <Link href={`/c/${idea.clientId}/strategy/premises`} className="btn">View premise</Link>
              </div>
            )}
            <div className="card card-pad" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <span className="label">Stage</span>
              <div className="seg" role="group" aria-label="Move to stage">
                {STAGES.map((s) => (
                  <button key={s.id} type="button" aria-pressed={idea.stage === s.id} onClick={() => changeStage(s.id)}>
                    {STAGE_LABEL[s.id]}
                  </button>
                ))}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span className="note">
                  {idea.stage === "confirmed"
                    ? "Confirmed. The shotlist is unlocked."
                    : idea.stage === "archived"
                      ? "Archived ideas are hidden from the board."
                      : "Confirm an idea to start its shotlist."}
                </span>
                <div style={{ display: "flex", gap: 8, flex: "none" }}>
                  {idea.stage === "archived" ? (
                    <button type="button" className="btn btn-alt" onClick={() => changeStage("idea")}>
                      Restore
                    </button>
                  ) : (
                    <button type="button" className="btn btn-alt" onClick={() => changeStage("archived")}>
                      <Icon name="archive" size={15} /> Archive
                    </button>
                  )}
                  <button type="button" className="btn btn-alt btn-danger" onClick={() => setDeleteOpen(true)}>
                    <Icon name="trash" size={15} /> Delete
                  </button>
                </div>
              </div>
            </div>

            {(idea.formats.includes("carousel") || idea.carousels.length > 0) && <CarouselCard idea={idea} />}
          </div>
        )}
        {/* The brief itself: team and client both edit it (clients can't change the owner). */}
        {tab === "brief" && (
          <div style={{ display: "contents" }}>
            <div className="card brief-list">
              <BriefText
                label="Title"
                value={idea.title}
                onSave={(v) => saveField("title", v, { title: v ?? idea.title })}
                required
              />
              <BriefText
                label="Hook (first 2 seconds)"
                value={idea.hook}
                placeholder="What stops the scroll?"
                onSave={(v) => saveField("hook", v, { hook: v })}
                multiline
              />
              <BriefText
                label="Key message"
                value={idea.keyMessage}
                placeholder="The one thing people should remember"
                onSave={(v) => saveField("keyMessage", v, { keyMessage: v })}
                multiline
              />
              <BriefText
                label="CTA"
                value={idea.cta}
                placeholder="e.g. Link in bio"
                onSave={(v) => saveField("cta", v, { cta: v })}
              />
              <BriefText
                label="Notes"
                value={idea.notes}
                placeholder="Anything else"
                onSave={(v) => saveField("notes", v, { notes: v })}
                multiline
              />
              <References
                refs={idea.refs}
                onAdd={(url, note) =>
                  save({ refs: [...idea.refs, { id: `tmp-${Date.now()}`, url, label: note }] }, () => addRef(idea.id, url, note ?? undefined))
                }
                onUpdate={(id, url, note) =>
                  save({ refs: idea.refs.map((r) => (r.id === id ? { ...r, url, label: note } : r)) }, () => updateRef(id, url, note))
                }
                onRemove={(id) => save({ refs: idea.refs.filter((r) => r.id !== id) }, () => removeRef(id))}
              />
              <DriveLink
                value={idea.driveUrl}
                note={idea.driveNote}
                onSave={(url, note) =>
                  save({ driveUrl: url, driveNote: note }, async () => {
                    const r = await updateIdeaField(idea.id, "driveUrl", url);
                    return r.ok ? updateIdeaField(idea.id, "driveNote", note) : r;
                  })
                }
              />
            </div>

            <div className="card brief-grid">
              <BriefDate
                label="Shoot date"
                value={idea.shootDate}
                onSave={(v) => saveField("shootDate", v, { shootDate: v ? new Date(`${v}T04:00:00Z`).toISOString() : null })}
              />
              <BriefDate
                label="Target post date"
                value={idea.postDate}
                onSave={(v) => saveField("postDate", v, { postDate: v ? new Date(`${v}T04:00:00Z`).toISOString() : null })}
              />
              <BriefText
                label="Shoot location"
                value={idea.shootLocation}
                placeholder="e.g. Studio B"
                onSave={(v) => saveField("shootLocation", v, { shootLocation: v })}
              />
              {isTeam && <div className="brief-item">
                <label className="label" htmlFor="owner">
                  Owner
                </label>
                <select
                  id="owner"
                  className="select"
                  value={idea.ownerId ?? ""}
                  onChange={(e) => {
                    const id = e.target.value || null;
                    saveField("ownerId", id, { ownerId: id, ownerName: team.find((t) => t.id === id)?.name ?? null });
                  }}
                >
                  <option value="">{DASH}</option>
                  {team.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>}
            </div>

            <div className="card brief-list">
              <div className="brief-item">
                <span className="label" id="fmt-label">
                  Format <span className="note">Pick all that apply</span>
                </span>
                <div className="chips wrap" role="group" aria-labelledby="fmt-label">
                  {IDEA_FORMATS.map((f) => {
                    const on = idea.formats.includes(f.id);
                    return (
                      <button
                        key={f.id}
                        type="button"
                        className="chip"
                        aria-pressed={on}
                        onClick={() => {
                          const picked = on ? idea.formats.filter((x) => x !== f.id) : [...idea.formats, f.id];
                          if (!picked.length) return toast("An idea needs at least one format", "error");
                          const next = IDEA_FORMATS.map((x) => x.id).filter((x) => picked.includes(x));
                          save({ formats: next, format: next[0] }, () => updateIdeaField(idea.id, "formats", next));
                        }}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="brief-item">
                <span className="label" id="plat-label">
                  Platforms <span className="note">Pick all that apply</span>
                </span>
                <div className="chips wrap" role="group" aria-labelledby="plat-label">
                  {PLATFORMS.filter((p) => IDEA_PLATFORMS.includes(p.id) || idea.platforms.includes(p.id)).map((p) => {
                    const on = idea.platforms.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className="chip"
                        aria-pressed={on}
                        onClick={() => {
                          const next = on ? idea.platforms.filter((x) => x !== p.id) : [...idea.platforms, p.id];
                          save({ platforms: next }, () => updateIdeaField(idea.id, "platforms", next));
                        }}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === "shots" && (idea.shots.length > 0 || !isTeam || idea.stage === "confirmed" || idea.stage === "posted") && (
          <div id="panel-shots" role="tabpanel" className="card card-pad">
            <ShotList ideaId={idea.id} shots={idea.shots} canEdit={isTeam} clientEdit={!isTeam} userId={viewer.id} history={idea.shotHistory} />
          </div>
        )}
        {tab === "shots" && idea.shots.length === 0 && isTeam && idea.stage !== "confirmed" && idea.stage !== "posted" && (
          <div id="panel-shots" role="tabpanel" className="card empty">
            Confirm this idea to start a shotlist.
          </div>
        )}

        {tab !== "cuts" && <IdeaComments ideaId={idea.id} comments={idea.comments} viewer={viewer} shared={idea.sharedWithClient} people={people} />}

        {tab === "cuts" && (
          <div id="panel-cuts" role="tabpanel" style={{ display: "contents" }}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className="note">Videos for this idea. Each keeps its versions and timecoded comments.</span>
              {isTeam && (
                <button type="button" className="btn btn-primary" disabled={!idea.storageOn} onClick={() => setUploadOpen(true)}>
                  <Icon name="plus" /> Upload edit
                </button>
              )}
            </div>
            {idea.edits.length ? (
              <EditCards clientId={idea.clientId} edits={idea.edits} showIdea={false} />
            ) : (
              <div className="card empty">{isTeam ? "No edits yet. Upload a cut to start the review." : "No videos for this idea yet."}</div>
            )}
            {uploadOpen && (
              <UploadSheet clientId={idea.clientId} ideas={[{ id: idea.id, title: idea.title }]} defaultIdeaId={idea.id} onClose={() => setUploadOpen(false)} />
            )}
          </div>
        )}
      </div>

      {deleteOpen && (
        <DeleteIdeaSheet
          idea={idea}
          onClose={() => setDeleteOpen(false)}
          onDeleted={() => router.replace(backHref)}
        />
      )}
      {stageSheet && (
        <Sheet title="Move to" onClose={() => setStageSheet(false)}>
          <div className="option-list">
            {(["idea", "shortlist", "confirmed", "posted", "archived"] as Stage[]).map((s) => (
              <button key={s} type="button" className="option" onClick={() => changeStage(s)}>
                <span className={`pill pill-${STAGE_TONE[s]}`}>{STAGE_LABEL[s]}</span>
                {idea.stage === s && (
                  <span className="check">
                    <Icon name="check" />
                  </span>
                )}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}

/** Click to edit inline. Enter (or blur) saves, Escape cancels. */
function BriefText({
  label,
  value,
  placeholder,
  onSave,
  multiline,
  required,
}: {
  label: string;
  value: string | null;
  placeholder?: string;
  onSave: (v: string | null) => void;
  multiline?: boolean;
  required?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const id = `f-${label.replace(/\W+/g, "-").toLowerCase()}`;

  useEffect(() => {
    if (editing) {
      ref.current?.focus();
      const len = ref.current?.value.length ?? 0;
      ref.current?.setSelectionRange(len, len);
    }
  }, [editing]);

  const commit = () => {
    setEditing(false);
    const next = draft.trim();
    if (required && !next) return setDraft(value ?? "");
    if (next !== (value ?? "")) onSave(next || null);
  };
  const cancel = () => {
    setDraft(value ?? "");
    setEditing(false);
  };

  return (
    <div className="brief-item">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      {editing ? (
        multiline ? (
          <textarea
            id={id}
            ref={ref}
            className="textarea"
            rows={3}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Escape") cancel();
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) commit();
            }}
          />
        ) : (
          <input
            id={id}
            ref={ref}
            className="input"
            value={draft}
            enterKeyHint="done"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Escape") cancel();
              if (e.key === "Enter") commit();
            }}
          />
        )
      ) : (
        <button
          id={id}
          type="button"
          className={`editable ${value ? "" : "placeholder"}`}
          onClick={() => {
            setDraft(value ?? "");
            setEditing(true);
          }}
        >
          {value || placeholder || DASH}
        </button>
      )}
    </div>
  );
}

const shortUrl = (u: string) => u.replace(/^https?:\/\/(www\.)?/, "");
const isDrive = (u: string) => /(^|\.)(drive|docs)\.google\.com/.test(u.replace(/^https?:\/\//, "").split("/")[0]);

/** A link plus an optional note, being added or changed. Enter saves; Escape cancels. */
function LinkEditor({
  url: url0,
  note: note0,
  placeholder,
  onSave,
  onCancel,
}: {
  url: string;
  note: string;
  placeholder: string;
  onSave: (url: string, note: string) => void;
  onCancel: () => void;
}) {
  const [url, setUrl] = useState(url0);
  const [note, setNote] = useState(note0);
  const submit = () => (url.trim() ? onSave(url.trim(), note.trim()) : onCancel());
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") onCancel();
    if (e.key === "Enter" && !(e.target instanceof HTMLTextAreaElement && e.shiftKey)) {
      e.preventDefault();
      submit();
    }
  };
  return (
    <div className="link-editor">
      <input
        className="input"
        type="url"
        inputMode="url"
        autoFocus
        placeholder={placeholder}
        aria-label="Link"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        onKeyDown={keys}
      />
      <textarea
        className="textarea"
        rows={2}
        maxLength={500}
        placeholder="Note or label (optional), e.g. Use the B-roll from 0:30"
        aria-label="Note for this link"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        onKeyDown={keys}
      />
      <div className="link-editor-actions">
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" onClick={submit} disabled={!url.trim()}>
          Save
        </button>
      </div>
    </div>
  );
}

/** A saved link: opens in a new tab, its note underneath, with edit and remove buttons. */
function LinkItem({
  url,
  note,
  drive,
  pending,
  onEdit,
  onRemove,
}: {
  url: string;
  note: string | null;
  drive?: boolean;
  pending?: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="link-item">
      <div className="ref-row">
        <Icon name={drive ? "external" : "link"} size={15} />
        <a href={url} target="_blank" rel="noopener noreferrer" title={url}>
          {drive && isDrive(url) ? "Open in Google Drive" : shortUrl(url)}
        </a>
        <button type="button" className="icon-btn" aria-label={note ? "Edit link and note" : "Edit link or add a note"} title={note ? "Edit" : "Add a note"} onClick={onEdit} disabled={pending}>
          <Icon name="pencil" size={14} />
        </button>
        <button type="button" className="icon-btn" aria-label={`Remove ${shortUrl(url)}`} onClick={onRemove} disabled={pending}>
          <Icon name="x" size={15} />
        </button>
      </div>
      {note && <div className="link-note pre-wrap">{note}</div>}
    </div>
  );
}

/** The idea's Google Drive folder or file, with an optional note. */
function DriveLink({
  value,
  note,
  onSave,
}: {
  value: string | null;
  note: string | null;
  onSave: (url: string | null, note: string | null) => void;
}) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="brief-item">
      <span className="label">Google Drive link</span>
      {editing ? (
        <LinkEditor
          url={value ?? ""}
          note={note ?? ""}
          placeholder="Paste a Google Drive folder or file link"
          onCancel={() => setEditing(false)}
          onSave={(u, n) => {
            setEditing(false);
            if (u !== (value ?? "") || n !== (note ?? "")) onSave(u, n || null);
          }}
        />
      ) : value ? (
        <LinkItem url={value} note={note} drive onEdit={() => setEditing(true)} onRemove={() => onSave(null, null)} />
      ) : (
        <button type="button" className="btn-link" style={{ alignSelf: "flex-start" }} onClick={() => setEditing(true)}>
          + Add Google Drive link
        </button>
      )}
    </div>
  );
}

function BriefDate({ label, value, onSave }: { label: string; value: string | null; onSave: (v: string | null) => void }) {
  const id = `d-${label.replace(/\W+/g, "-").toLowerCase()}`;
  const [editing, setEditing] = useState(false);
  return (
    <div className="brief-item">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      {editing ? (
        <input
          id={id}
          type="date"
          className="input"
          autoFocus
          defaultValue={toDateInput(value)}
          onBlur={(e) => {
            setEditing(false);
            const v = e.target.value || null;
            if ((v ?? "") !== toDateInput(value)) onSave(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") setEditing(false);
          }}
        />
      ) : (
        <button id={id} type="button" className={`editable ${value ? "" : "placeholder"}`} onClick={() => setEditing(true)}>
          {value ? fmtDay(value) : DASH}
        </button>
      )}
    </div>
  );
}

function References({
  refs,
  onAdd,
  onUpdate,
  onRemove,
}: {
  refs: DetailIdea["refs"];
  onAdd: (url: string, note: string | null) => void;
  onUpdate: (id: string, url: string, note: string | null) => void;
  onRemove: (id: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const links = refs.filter((r) => r.url);
  return (
    <div className="brief-item">
      <span className="label">Reference links</span>
      <div className="ref-list">
        {links.length === 0 && !adding && <span className="muted">{DASH}</span>}
        {links.map((r) =>
          editing === r.id ? (
            <LinkEditor
              key={r.id}
              url={r.url!}
              note={r.label ?? ""}
              placeholder="Paste a link"
              onCancel={() => setEditing(null)}
              onSave={(u, n) => {
                setEditing(null);
                if (u !== r.url || n !== (r.label ?? "")) onUpdate(r.id, u, n || null);
              }}
            />
          ) : (
            <LinkItem
              key={r.id}
              url={r.url!}
              note={r.label}
              pending={r.id.startsWith("tmp-")}
              onEdit={() => setEditing(r.id)}
              onRemove={() => onRemove(r.id)}
            />
          ),
        )}
        {adding ? (
          <LinkEditor
            url=""
            note=""
            placeholder="Paste a link"
            onCancel={() => setAdding(false)}
            onSave={(u, n) => {
              setAdding(false);
              onAdd(u, n || null);
            }}
          />
        ) : (
          <button type="button" className="btn-link" style={{ alignSelf: "flex-start" }} onClick={() => setAdding(true)}>
            + Add link
          </button>
        )}
      </div>
    </div>
  );
}

function CarouselCard({ idea }: { idea: DetailIdea }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const build = () =>
    start(async () => {
      const r = await createCarousel(idea.clientId, idea.id);
      if (!r.ok) toast(r.error, "error");
      else if (r.data) router.push(`/c/${idea.clientId}/carousels/${r.data.id}`);
    });
  return (
    <div className="card card-pad idea-carousels">
      <div className="idea-carousels-head">
        <span className="label">Carousel</span>
        <button type="button" className="btn" onClick={build} disabled={pending}>
          <Icon name="slides" size={15} /> {pending ? "Opening…" : idea.carousels.length ? "Build another" : "Build carousel"}
        </button>
      </div>
      {idea.carousels.length === 0 ? (
        <span className="note">Opens the carousel studio with this idea&apos;s hook and key message as the brief.</span>
      ) : (
        <ul>
          {idea.carousels.map((c) => (
            <li key={c.id}>
              <Link href={`/c/${idea.clientId}/carousels/${c.id}`}>{c.title}</Link>
              <span className="note">{c.count} slide{c.count === 1 ? "" : "s"}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
