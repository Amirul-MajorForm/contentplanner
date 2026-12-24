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
import { BriefDetails, DecisionCard, IdeaComments, ShareCard, type IdeaComment } from "./IdeaCollab";
import {
  DASH,
  FORMATS,
  FORMAT_LABEL,
  PLATFORMS,
  STAGES,
  STAGE_LABEL,
  STAGE_TONE,
  platformsText,
} from "@/lib/constants";
import { fmtDay, toDateInput } from "@/lib/dates";
import { addRef, removeRef, setStage, updateIdeaField, type EditableField } from "@/app/actions";
import { createCarousel } from "@/app/carousel-actions";
import { useRouter } from "next/navigation";

export type DetailIdea = {
  id: string;
  tags: string[];
  clientId: string;
  title: string;
  format: Format;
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
}: {
  idea: DetailIdea;
  team: { id: string; name: string }[];
  initialTab: Tab;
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
                {FORMAT_LABEL[idea.format]} · {platformsText(idea.platforms)}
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

            {(idea.format === "carousel" || idea.carousels.length > 0) && <CarouselCard idea={idea} />}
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
                onAdd={(url) =>
                  save({ refs: [...idea.refs, { id: `tmp-${Date.now()}`, url, label: null }] }, () => addRef(idea.id, url))
                }
                onRemove={(id) => save({ refs: idea.refs.filter((r) => r.id !== id) }, () => removeRef(id))}
              />
              <DriveLink value={idea.driveUrl} onSave={(v) => saveField("driveUrl", v, { driveUrl: v })} />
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
                  Format
                </span>
                <div className="chips wrap" role="group" aria-labelledby="fmt-label">
                  {FORMATS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className="chip"
                      aria-pressed={idea.format === f.id}
                      onClick={() => idea.format !== f.id && saveField("format", f.id, { format: f.id })}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="brief-item">
                <span className="label" id="plat-label">
                  Platforms
                </span>
                <div className="chips wrap" role="group" aria-labelledby="plat-label">
                  {PLATFORMS.map((p) => {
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

        {tab !== "cuts" && <IdeaComments ideaId={idea.id} comments={idea.comments} viewer={viewer} shared={idea.sharedWithClient} />}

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

/** The idea's Google Drive folder: a link to open, with Change / Remove, or a field to paste one. */
function DriveLink({ value, onSave }: { value: string | null; onSave: (v: string | null) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");
  const commit = () => {
    setEditing(false);
    const next = draft.trim();
    if (next !== (value ?? "")) onSave(next || null);
  };
  return (
    <div className="brief-item">
      <label className="label" htmlFor="f-drive">
        Google Drive link
      </label>
      {editing ? (
        <div style={{ display: "flex", gap: 8 }}>
          <input
            id="f-drive"
            className="input"
            type="url"
            inputMode="url"
            autoFocus
            placeholder="Paste a Google Drive folder or file link"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
              if (e.key === "Escape") {
                setDraft(value ?? "");
                setEditing(false);
              }
            }}
          />
          <button type="button" className="btn" onClick={commit}>
            Save
          </button>
        </div>
      ) : value ? (
        <div className="ref-row drive-row">
          <Icon name="external" size={15} />
          <a href={value} target="_blank" rel="noopener noreferrer">
            {/drive\.google\.com|docs\.google\.com/.test(value) ? "Open in Google Drive" : value.replace(/^https?:\/\/(www\.)?/, "")}
          </a>
          <button type="button" className="btn-link" onClick={() => { setDraft(value); setEditing(true); }}>
            Change
          </button>
          <button type="button" className="icon-btn" aria-label="Remove Google Drive link" onClick={() => onSave(null)}>
            <Icon name="x" size={15} />
          </button>
        </div>
      ) : (
        <button id="f-drive" type="button" className="btn-link" style={{ alignSelf: "flex-start" }} onClick={() => { setDraft(""); setEditing(true); }}>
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
  onRemove,
}: {
  refs: DetailIdea["refs"];
  onAdd: (url: string) => void;
  onRemove: (id: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("");
  const links = refs.filter((r) => r.url);
  const submit = () => {
    if (url.trim()) onAdd(url.trim());
    setUrl("");
    setAdding(false);
  };
  return (
    <div className="brief-item">
      <span className="label">Reference links</span>
      <div className="ref-list">
        {links.length === 0 && !adding && <span className="muted">{DASH}</span>}
        {links.map((r) => (
          <div key={r.id} className="ref-row">
            <Icon name="link" size={15} />
            <a href={r.url!} target="_blank" rel="noopener noreferrer">
              {r.label || r.url!.replace(/^https?:\/\/(www\.)?/, "")}
            </a>
            <button
              type="button"
              className="icon-btn"
              aria-label={`Remove ${r.label || r.url}`}
              onClick={() => onRemove(r.id)}
              disabled={r.id.startsWith("tmp-")}
            >
              <Icon name="x" size={15} />
            </button>
          </div>
        ))}
        {adding ? (
          <div style={{ display: "flex", gap: 8 }}>
            <input
              className="input"
              type="url"
              inputMode="url"
              autoFocus
              placeholder="Paste a link"
              aria-label="Reference link"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") submit();
                if (e.key === "Escape") setAdding(false);
              }}
            />
            <button type="button" className="btn" onClick={submit}>
              Add
            </button>
          </div>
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
