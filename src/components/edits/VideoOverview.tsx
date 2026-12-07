"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Format, Platform, Stage } from "@prisma/client";
import { updateEdit } from "@/app/edit-actions";
import { FORMAT_LABEL, STAGE_LABEL, platformsText } from "@/lib/constants";
import { fmtDay } from "@/lib/dates";
import { Icon } from "../Icon";
import { useRun } from "../strategy/common";
import { useToast } from "../Toast";

export type Overview = {
  idea: {
    id: string;
    title: string;
    stage: Stage;
    format: Format;
    platforms: Platform[];
    hook: string | null;
    keyMessage: string | null;
    cta: string | null;
    postDate: Date | null;
    shootDate: Date | null;
    shootLocation: string | null;
    shots: { id: string; title: string; shotType: string | null; done: boolean }[];
  } | null;
  finalDriveUrl: string | null;
  caption: string | null;
  script: string | null;
};

type SectionId = "idea" | "shoot" | "files" | "caption" | "script";
const DEFAULT_OPEN: Record<SectionId, boolean> = { idea: true, shoot: false, files: true, caption: true, script: false };
const STORE = "cl.overview.open";
const CAPTION_LIMIT = 2200; // Instagram and TikTok caption limit

function useOpenState() {
  const [open, setOpen] = useState(DEFAULT_OPEN);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? "{}");
      setOpen((o) => ({ ...o, ...saved }));
    } catch {
      /* private mode or bad data: keep defaults */
    }
    // Only animate after the saved state is applied, so the page doesn't fold on load.
    requestAnimationFrame(() => setReady(true));
  }, []);
  const save = (next: Record<SectionId, boolean>) => {
    setOpen(next);
    try {
      localStorage.setItem(STORE, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };
  return { open, ready, toggle: (id: SectionId) => save({ ...open, [id]: !open[id] }), setAll: (v: boolean) => save(Object.fromEntries(Object.keys(open).map((k) => [k, v])) as Record<SectionId, boolean>) };
}

function Section({
  id,
  title,
  icon,
  summary,
  open,
  onToggle,
  children,
}: {
  id: SectionId;
  title: string;
  icon: string;
  summary?: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="ov-sec" data-open={open}>
      <button type="button" className="ov-head" aria-expanded={open} aria-controls={`ov-${id}`} onClick={onToggle}>
        <span className="ov-icon" aria-hidden="true"><Icon name={icon} size={15} /></span>
        <span className="ov-title">{title}</span>
        {!open && summary && <span className="ov-summary">{summary}</span>}
        <span className="ov-chev" aria-hidden="true"><Icon name="down" size={16} /></span>
      </button>
      <div className="ov-body" id={`ov-${id}`} inert={!open}>
        <div className="ov-inner">{children}</div>
      </div>
    </section>
  );
}

function useCopy() {
  const toast = useToast();
  return async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied`);
    } catch {
      toast("Couldn't copy. Select the text and copy it instead.", "error");
    }
  };
}

/** Team: click to edit in place. Clients only ever see filled-in values. */
function EditableText({
  editId,
  field,
  value,
  isTeam,
  placeholder,
  addLabel,
  rows = 5,
  render,
}: {
  editId: string;
  field: "caption" | "script" | "finalDriveUrl";
  value: string | null;
  isTeam: boolean;
  placeholder: string;
  addLabel: string;
  rows?: number;
  render: (v: string) => React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");
  const run = useRun();
  const save = () => run.run(() => updateEdit(editId, { [field]: draft }), () => setEditing(false), "Saved");
  const cancel = () => {
    setDraft(value ?? "");
    setEditing(false);
  };

  if (editing) {
    const common = {
      id: `ov-input-${field}`,
      value: draft,
      autoFocus: true,
      placeholder,
      disabled: run.pending,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setDraft(e.target.value),
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          cancel();
        }
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey || field === "finalDriveUrl")) {
          e.preventDefault();
          save();
        }
      },
    };
    return (
      <div className="stack" style={{ gap: 8 }}>
        <label className="sr-only" htmlFor={common.id}>{addLabel}</label>
        {field === "finalDriveUrl" ? (
          <input {...common} className="input" type="url" inputMode="url" />
        ) : (
          <textarea {...common} className="textarea" rows={rows} />
        )}
        <div className="ov-edit-foot">
          {field === "caption" && <span className={`note${draft.length > CAPTION_LIMIT ? " over" : ""}`}>{draft.length.toLocaleString()} / {CAPTION_LIMIT.toLocaleString()}</span>}
          {field === "script" && <span className="note">{readTime(draft)}</span>}
          <span style={{ flex: 1 }} />
          <button type="button" className="btn" onClick={cancel} disabled={run.pending}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={run.pending || draft === (value ?? "")}>
            {run.pending ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    );
  }

  if (!value) {
    return isTeam ? (
      <button type="button" className="ov-add" onClick={() => setEditing(true)}>
        <Icon name="plus" size={14} /> {addLabel}
      </button>
    ) : null;
  }
  return (
    <div className="stack" style={{ gap: 8 }}>
      {render(value)}
      {isTeam && (
        <button type="button" className="btn-link ov-edit-link" onClick={() => { setDraft(value); setEditing(true); }}>
          Edit
        </button>
      )}
    </div>
  );
}

function readTime(text: string) {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const secs = Math.round((words / 150) * 60); // ~150 spoken words a minute
  return `${words} word${words === 1 ? "" : "s"} · about ${secs < 60 ? `${secs}s` : `${Math.floor(secs / 60)}m ${secs % 60}s`} spoken`;
}

const firstLine = (t: string) => t.split("\n").find((l) => l.trim())?.trim() ?? "";

/** The "what is this video" panel under the player: idea, shoot, delivery files, caption and script. */
export function VideoOverview({
  clientId,
  editId,
  overview,
  isTeam,
  onLinkIdea,
}: {
  clientId: string;
  editId: string;
  overview: Overview;
  isTeam: boolean;
  onLinkIdea?: () => void;
}) {
  const { open, ready, toggle, setAll } = useOpenState();
  const copy = useCopy();
  const { idea, finalDriveUrl, caption, script } = overview;
  const shots = idea?.shots ?? [];
  const doneShots = shots.filter((s) => s.done).length;
  const hasShoot = !!idea && (!!idea.shootDate || !!idea.shootLocation || shots.length > 0);

  // Clients see only what has been filled in; the team also sees empty slots to fill.
  const show = {
    idea: !!idea || isTeam,
    shoot: hasShoot,
    files: !!finalDriveUrl || isTeam,
    caption: !!caption || isTeam,
    script: !!script || isTeam,
  };
  const visible = (Object.keys(show) as SectionId[]).filter((k) => show[k]);
  if (visible.length === 0) return null;
  const allOpen = visible.every((k) => open[k]);

  const briefRows = idea
    ? ([
        ["Hook", idea.hook],
        ["Key message", idea.keyMessage],
        ["CTA", idea.cta],
      ] as const).filter(([, v]) => v)
    : [];
  const driveLabel = finalDriveUrl && /drive\.google\.com|docs\.google\.com/i.test(finalDriveUrl) ? "Open in Google Drive" : "Open final files";

  return (
    <div className={`card overview${ready ? " ready" : ""}`}>
      <div className="ov-top">
        <h2>Overview</h2>
        <button type="button" className="btn-link" onClick={() => setAll(!allOpen)}>
          {allOpen ? "Collapse all" : "Expand all"}
        </button>
      </div>

      {show.idea && (
        <Section id="idea" title="Idea" icon="bulb" open={open.idea} onToggle={() => toggle("idea")} summary={idea?.title ?? "Not linked"}>
          {idea ? (
            <div className="stack" style={{ gap: 10 }}>
              <div>
                <Link href={`/c/${clientId}/ideas/${idea.id}`} className="ov-link-title">
                  {idea.title} <Icon name="external" size={13} />
                </Link>
                <div className="note" style={{ marginTop: 2 }}>
                  {FORMAT_LABEL[idea.format]} · {platformsText(idea.platforms)}
                  {isTeam ? ` · ${STAGE_LABEL[idea.stage]}` : ""}
                  {idea.postDate ? ` · Posting ${fmtDay(idea.postDate)}` : ""}
                </div>
              </div>
              {briefRows.length > 0 ? (
                <dl className="ov-dl">
                  {briefRows.map(([k, v]) => (
                    <div key={k}>
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="note" style={{ margin: 0 }}>No hook, key message or CTA written yet.</p>
              )}
            </div>
          ) : (
            <div className="ov-empty">
              Link this video to its idea to show the brief and shoot here.
              {onLinkIdea && <button type="button" className="btn" onClick={onLinkIdea}>Link an idea</button>}
            </div>
          )}
        </Section>
      )}

      {show.shoot && idea && (
        <Section
          id="shoot"
          title="Shoot"
          icon="camera"
          open={open.shoot}
          onToggle={() => toggle("shoot")}
          summary={[idea.shootDate ? fmtDay(idea.shootDate) : null, shots.length ? `${doneShots}/${shots.length} shots` : null].filter(Boolean).join(" · ")}
        >
          <div className="stack" style={{ gap: 10 }}>
            {(idea.shootDate || idea.shootLocation) && (
              <div className="ov-facts">
                {idea.shootDate && <span><Icon name="calendar" size={14} /> {fmtDay(idea.shootDate)}</span>}
                {idea.shootLocation && <span><Icon name="compass" size={14} /> {idea.shootLocation}</span>}
              </div>
            )}
            {shots.length > 0 && (
              <>
                <div className="ov-progress" aria-label={`${doneShots} of ${shots.length} shots done`}>
                  <div style={{ width: `${(doneShots / shots.length) * 100}%` }} />
                </div>
                <ol className="ov-shots">
                  {shots.map((s) => (
                    <li key={s.id} className={s.done ? "done" : ""}>
                      <span className="ov-tick" aria-label={s.done ? "Done" : "Not done"}>{s.done && <Icon name="check" size={12} />}</span>
                      <span>{s.title}{s.shotType ? <span className="note"> · {s.shotType}</span> : null}</span>
                    </li>
                  ))}
                </ol>
              </>
            )}
            <Link href={`/c/${clientId}/shoots`} className="btn-link" style={{ alignSelf: "flex-start" }}>See all shoots</Link>
          </div>
        </Section>
      )}

      {show.files && (
        <Section id="files" title="Final files" icon="link" open={open.files} onToggle={() => toggle("files")} summary={finalDriveUrl ? "Linked" : "Not added"}>
          <EditableText
            editId={editId}
            field="finalDriveUrl"
            value={finalDriveUrl}
            isTeam={isTeam}
            placeholder="https://drive.google.com/…"
            addLabel="Add final Google Drive link"
            render={(url) => (
              <div className="ov-drive">
                <a href={url} target="_blank" rel="noopener noreferrer" className="btn btn-primary">
                  <Icon name="external" size={14} /> {driveLabel}
                </a>
                <button type="button" className="btn" onClick={() => copy(url, "Link")}>Copy link</button>
                <span className="note ov-url">{url.replace(/^https?:\/\//, "")}</span>
              </div>
            )}
          />
        </Section>
      )}

      {show.caption && (
        <Section id="caption" title="Caption" icon="text" open={open.caption} onToggle={() => toggle("caption")} summary={caption ? firstLine(caption) : "Not added"}>
          <EditableText
            editId={editId}
            field="caption"
            value={caption}
            isTeam={isTeam}
            placeholder="Write the post caption, hashtags included"
            addLabel="Add caption"
            render={(t) => (
              <>
                <div className="ov-text">{t}</div>
                <div className="ov-text-foot">
                  <span className="note">{t.length.toLocaleString()} characters</span>
                  <button type="button" className="btn" onClick={() => copy(t, "Caption")}>Copy caption</button>
                </div>
              </>
            )}
          />
        </Section>
      )}

      {show.script && (
        <Section id="script" title="Script" icon="file" open={open.script} onToggle={() => toggle("script")} summary={script ? readTime(script) : "Not added"}>
          <EditableText
            editId={editId}
            field="script"
            value={script}
            isTeam={isTeam}
            rows={8}
            placeholder="Voiceover, on-screen text and lines, in order"
            addLabel="Add script"
            render={(t) => (
              <>
                <div className="ov-text">{t}</div>
                <div className="ov-text-foot">
                  <span className="note">{readTime(t)}</span>
                  <button type="button" className="btn" onClick={() => copy(t, "Script")}>Copy script</button>
                </div>
              </>
            )}
          />
        </Section>
      )}
    </div>
  );
}
