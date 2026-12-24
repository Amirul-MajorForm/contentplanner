"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { EditStatus } from "@prisma/client";
import { updateEdit } from "@/app/edit-actions";
import { EDIT_STATUSES, EDIT_STATUS_LABEL, EDIT_STATUS_TONE, fmtBytes, fmtTime } from "@/lib/constants";
import { fmtAge } from "@/lib/dates";
import { Icon } from "../Icon";
import { Sheet } from "../Sheet";
import { useShell } from "../Shell";
import { Greeting } from "../Greeting";
import { DeleteEditSheet } from "./DeleteEditSheet";
import { useToast } from "../Toast";
import { grabFrame, isAbort, readMeta, saveThumbnail, uploadVideo, type Meta } from "./upload";

export type EditCardData = {
  id: string;
  title: string;
  status: EditStatus;
  idea: { id: string; title: string } | null;
  version: number;
  versions: number;
  thumbUrl: string | null;
  durationSec: number | null;
  openComments: number;
  approvedVersion: number | null;
  sharedWithClient: boolean;
  updatedAt: Date;
};

export function EditCards({ clientId, edits, showIdea = true }: { clientId: string; edits: EditCardData[]; showIdea?: boolean }) {
  const { user } = useShell();
  const router = useRouter();
  const [deleting, setDeleting] = useState<EditCardData | null>(null);
  // Deleted edits leave the grid at once, before the refreshed list arrives.
  const [gone, setGone] = useState<Set<string>>(() => new Set());
  return (
    <div className="edit-grid">
      {edits.filter((e) => !gone.has(e.id)).map((e) => (
        <div key={e.id} className="edit-item">
        <Link href={`/c/${clientId}/edits/${e.id}`} className="card edit-card">
          <div className="edit-thumb">
            {e.thumbUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={e.thumbUrl} alt="" loading="lazy" />
            ) : (
              <Icon name="video" size={28} />
            )}
            {e.durationSec != null && <span className="edit-dur">{fmtTime(e.durationSec)}</span>}
            <span className="edit-ver">v{e.version}</span>
          </div>
          <div className="edit-body">
            <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
              <span className="edit-title">{e.title}</span>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <span className={`pill pill-${EDIT_STATUS_TONE[e.status]}`}>
                {EDIT_STATUS_LABEL[e.status]}
                {e.status === "approved" && e.approvedVersion && e.approvedVersion !== e.version ? ` (v${e.approvedVersion})` : ""}
              </span>
              {e.openComments > 0 && <span className="pill pill-warn">{e.openComments} open</span>}
              {!e.sharedWithClient && <span className="pill pill-ended" title="Only the team can see this edit">Hidden from client</span>}
            </div>
            <div className="meta">
              {showIdea && (e.idea ? e.idea.title : "Not linked to an idea")}
              {showIdea ? " · " : ""}
              {e.versions > 1 ? `${e.versions} versions · ` : ""}updated {fmtAge(e.updatedAt)}
            </div>
          </div>
        </Link>
        {user.isTeam && (
          <button type="button" className="edit-del" onClick={() => setDeleting(e)} aria-label={`Delete ${e.title}`} title="Delete edit">
            <Icon name="trash" size={15} />
          </button>
        )}
        </div>
      ))}
      {deleting && (
        <DeleteEditSheet
          edit={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setGone((g) => new Set(g).add(deleting.id));
            setDeleting(null);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

type Job = {
  file: File;
  meta: Meta | null;
  thumbUrl: string | null;
  phase: "reading" | "uploading" | "saving";
  progress: number;
  startedAt: number;
};
type Done = { editId: string; versionId: string; number: number; title: string; thumbUrl: string | null; file: File; meta: Meta | null };

const baseName = (f: File) => f.name.replace(/\.[^.]+$/, "");

function eta(job: Job) {
  if (job.phase !== "uploading" || job.progress < 0.02) return null;
  const elapsed = (Date.now() - job.startedAt) / 1000;
  const left = (elapsed / job.progress) * (1 - job.progress);
  if (!Number.isFinite(left)) return null;
  return left < 60 ? `${Math.max(1, Math.round(left))}s left` : `${Math.round(left / 60)} min left`;
}

/** Inline upload card: file, poster frame, progress bar and cancel. */
function UploadProgress({ job, onCancel }: { job: Job; onCancel: () => void }) {
  const pct = Math.round(job.progress * 100);
  const label =
    job.phase === "reading" ? "Preparing…" : job.phase === "saving" ? "Finishing…" : `Uploading ${pct}%`;
  return (
    <div className="card upload-card" aria-live="polite">
      <div className="up-thumb">
        {job.thumbUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={job.thumbUrl} alt="" />
        ) : (
          <Icon name="video" size={22} />
        )}
      </div>
      <div className="up-main">
        <div className="up-name">{job.file.name}</div>
        <div
          className={`q-progress${job.phase === "uploading" ? "" : " indeterminate"}`}
          role="progressbar"
          aria-label="Upload progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={job.phase === "uploading" ? pct : undefined}
        >
          <div style={{ width: `${job.phase === "uploading" ? pct : 0}%` }} />
        </div>
        <div className="up-stats">
          <span>
            <strong style={{ color: "var(--text)" }}>{label}</strong>
            {job.phase === "uploading" && ` · ${fmtBytes(job.file.size * job.progress)} of ${fmtBytes(job.file.size)}`}
          </span>
          <span>{eta(job)}</span>
        </div>
      </div>
      <button type="button" className="btn" onClick={onCancel} disabled={job.phase === "saving"}>
        Cancel
      </button>
    </div>
  );
}

/** Popup after an upload: name it and optionally link an idea. */
function UploadedDialog({
  clientId,
  done,
  ideas,
  onClose,
}: {
  clientId: string;
  done: Done;
  ideas: { id: string; title: string }[];
  onClose: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [title, setTitle] = useState(done.title);
  const [ideaId, setIdeaId] = useState("");
  const [pending, start] = useTransition();
  const firstFrame = Math.min(1, (done.meta?.durationSec ?? 2) / 4);
  const [frame, setFrame] = useState(firstFrame);
  const video = useRef<HTMLVideoElement>(null);
  const [src] = useState(() => URL.createObjectURL(done.file));
  useEffect(() => () => URL.revokeObjectURL(src), [src]);

  const save = (open: boolean) =>
    start(async () => {
      if (frame !== firstFrame && video.current) {
        const blob = await grabFrame(video.current);
        if (blob) {
          const r = await saveThumbnail(done.versionId, blob, frame);
          if (!r.ok) toast(r.error, "error");
        }
      }
      if (title.trim() !== done.title || ideaId) {
        const r = await updateEdit(done.editId, { title: title.trim() || done.title, ideaId: ideaId || null });
        if (!r.ok) return toast(r.error, "error");
      }
      onClose();
      if (open) router.push(`/c/${clientId}/edits/${done.editId}`);
      router.refresh();
    });

  return (
    <Sheet
      center
      title="Video uploaded"
      onClose={() => save(false)}
      footer={
        <div className="row" style={{ width: "100%" }}>
          <button type="button" className="btn" disabled={pending} onClick={() => save(false)}>
            Save
          </button>
          <button type="button" className="btn btn-primary" style={{ flex: 1 }} disabled={pending} onClick={() => save(true)}>
            {pending ? "Saving…" : "Save and review"}
          </button>
        </div>
      }
    >
      <form
        id="uploaded-form"
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          save(true);
        }}
      >
        {done.meta?.playable && done.meta.durationSec ? (
          <div className="frame-pick">
            <video
              ref={video}
              src={src}
              muted
              playsInline
              preload="auto"
              onLoadedMetadata={(e) => (e.currentTarget.currentTime = firstFrame)}
            />
            <div className="frame-row">
              <label htmlFor="thumb-frame" style={{ whiteSpace: "nowrap" }}>Thumbnail frame</label>
              <input
                id="thumb-frame"
                type="range"
                min={0}
                max={done.meta.durationSec}
                step={0.04}
                value={frame}
                onChange={(e) => {
                  const t = Number(e.target.value);
                  setFrame(t);
                  if (video.current) video.current.currentTime = t;
                }}
              />
              <span className="tc">{fmtTime(frame)}</span>
            </div>
          </div>
        ) : done.thumbUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="uploaded-preview" src={done.thumbUrl} alt="" />
        ) : null}
        <div className="note" style={{ margin: 0 }}>
          {done.file.name} · {fmtBytes(done.file.size)}
          {done.meta?.durationSec ? ` · ${fmtTime(done.meta.durationSec)}` : ""}
        </div>
        {done.meta && !done.meta.playable && (
          <div className="banner warn">This browser can&apos;t play this file, so others may not either. Export as MP4 (H.264) if you can.</div>
        )}
        <div className="field">
          <label className="label" htmlFor="up-title">Title</label>
          <input id="up-title" className="input" autoFocus value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label className="label" htmlFor="up-idea">Idea</label>
          <select id="up-idea" className="select" value={ideaId} onChange={(e) => setIdeaId(e.target.value)}>
            <option value="">Not linked to an idea</option>
            {ideas.map((i) => (
              <option key={i.id} value={i.id}>{i.title}</option>
            ))}
          </select>
          <span className="note">Optional. You can link or unlink it later.</span>
        </div>
      </form>
    </Sheet>
  );
}

export function EditsView({
  clientId,
  clientName,
  edits,
  ideas,
  storageOn,
  canUpload: mayUpload = true,
}: {
  clientId: string;
  clientName: string;
  edits: EditCardData[];
  ideas: { id: string; title: string }[];
  storageOn: boolean;
  /** False for client logins: they review, the team uploads. */
  canUpload?: boolean;
}) {
  const { openDrawer } = useShell();
  const toast = useToast();
  const router = useRouter();
  const [status, setStatus] = useState<EditStatus | "all">("all");
  const [link, setLink] = useState<"all" | "linked" | "unlinked">("all");
  const [job, setJob] = useState<Job | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const dragDepth = useRef(0);
  const shown = edits.filter(
    (e) => (status === "all" || e.status === status) && (link === "all" || (link === "linked" ? e.idea : !e.idea)),
  );
  const count = (s: EditStatus) => edits.filter((e) => e.status === s).length;
  const canUpload = mayUpload && storageOn && !job;

  // Leaving the page cancels an upload in progress (and cleans up the half-made version).
  useEffect(() => () => abort.current?.abort(), []);

  // Warn before closing the tab mid-upload.
  useEffect(() => {
    if (!job) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [job]);

  const begin = async (file: File | undefined) => {
    if (!file || !canUpload) return;
    if (!file.type.startsWith("video/")) return toast("Choose a video file (MP4 works best)", "error");
    const ctl = new AbortController();
    abort.current = ctl;
    const startedAt = Date.now();
    setJob({ file, meta: null, thumbUrl: null, phase: "reading", progress: 0, startedAt });
    const meta = await readMeta(file);
    const thumbUrl = meta.thumb ? URL.createObjectURL(meta.thumb) : null;
    setJob((j) => j && { ...j, meta, thumbUrl });
    const title = baseName(file);
    try {
      const t = await uploadVideo({
        clientId,
        file,
        meta,
        title,
        ideaId: null,
        signal: ctl.signal,
        onPhase: (phase) => setJob((j) => j && { ...j, phase, startedAt: phase === "uploading" ? Date.now() : j.startedAt }),
        onProgress: (progress) => setJob((j) => j && { ...j, progress }),
      });
      setDone({ editId: t.editId, versionId: t.versionId, number: t.number, title, thumbUrl, file, meta });
      router.refresh();
    } catch (e) {
      if (thumbUrl) URL.revokeObjectURL(thumbUrl);
      toast(isAbort(e) ? "Upload cancelled" : e instanceof Error ? e.message : "Upload failed", isAbort(e) ? "info" : "error");
    } finally {
      setJob(null);
      abort.current = null;
    }
  };

  const closeDone = () => {
    if (done?.thumbUrl) URL.revokeObjectURL(done.thumbUrl);
    setDone(null);
  };

  // Drop a video anywhere on the page.
  const dropProps = mayUpload && storageOn
    ? {
        onDragEnter: (e: React.DragEvent) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          dragDepth.current += 1;
          setDrag(true);
        },
        onDragLeave: () => {
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (!dragDepth.current) setDrag(false);
        },
        onDragOver: (e: React.DragEvent) => {
          if (e.dataTransfer.types.includes("Files")) e.preventDefault();
        },
        onDrop: (e: React.DragEvent) => {
          e.preventDefault();
          dragDepth.current = 0;
          setDrag(false);
          begin(e.dataTransfer.files?.[0]);
        },
      }
    : {};

  return (
    <div {...dropProps} style={{ display: "contents" }}>
      <input
        ref={input}
        type="file"
        accept="video/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          begin(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      <header className="header">
        <div className="header-row">
          <button type="button" className="icon-btn alt only-mobile" onClick={openDrawer} aria-label="Open menu">
            <Icon name="menu" size={20} />
          </button>
          <div className="header-title">
            <h1>{mayUpload ? <>Edits &amp; Approvals</> : <Greeting />}</h1>
            <div className="sub">
              {mayUpload ? <>{clientName} · videos, versions and review</> : <>Edits &amp; Approvals · {clientName} videos from MajorForm to review</>}
            </div>
          </div>
          {mayUpload && (
            <button type="button" className="btn btn-primary" disabled={!canUpload} onClick={() => input.current?.click()}>
              <Icon name="plus" /> <span className="only-desktop">Upload edit</span><span className="only-mobile">Upload</span>
            </button>
          )}
        </div>
        <div className="seg" role="group" aria-label="Filter by status" style={{ marginTop: 12 }}>
          <button type="button" aria-pressed={status === "all"} onClick={() => setStatus("all")}>
            All<span className="count">{edits.length}</span>
          </button>
          {EDIT_STATUSES.map((s) => (
            <button key={s.id} type="button" aria-pressed={status === s.id} onClick={() => setStatus(s.id)}>
              {s.label}
              <span className="count">{count(s.id)}</span>
            </button>
          ))}
        </div>
      </header>
      <div className="content">
        {!storageOn && mayUpload && (
          <div className="banner warn">
            Video storage isn&apos;t set up yet. Add a Railway Storage Bucket and its variables (BUCKET, ENDPOINT, ACCESS_KEY_ID, SECRET_ACCESS_KEY,
            REGION) to the web service to turn on uploads.
          </div>
        )}
        {job ? (
          <UploadProgress job={job} onCancel={() => abort.current?.abort()} />
        ) : (
          storageOn && mayUpload && (
            <button
              type="button"
              className={`upload-drop${edits.length ? " compact" : ""}${drag ? " drag" : ""}`}
              onClick={() => input.current?.click()}
            >
              <span className="drop-icon">
                <Icon name="up" size={edits.length ? 14 : 18} />
              </span>
              {edits.length ? (
                <span>
                  <strong className="only-desktop">Drop a video here</strong>{" "}
                  <span className="note only-desktop">or click to choose · MP4 (H.264) up to 4 GB</span>
                  <strong className="only-mobile">Tap to upload a video</strong>
                </span>
              ) : (
                <>
                  <strong className="only-desktop">Drop a video here, or click to choose</strong>
                  <strong className="only-mobile">Tap to upload a video</strong>
                  <span className="note">MP4 (H.264) plays everywhere. Up to 4 GB. You&apos;ll name it and link an idea after it uploads.</span>
                </>
              )}
            </button>
          )
        )}
        {edits.length > 0 && (
          <div className="chips" role="group" aria-label="Filter by idea">
            {(
              [
                ["all", "All videos"],
                ["linked", "Linked to an idea"],
                ["unlinked", "Not linked"],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" className="chip" aria-pressed={link === id} onClick={() => setLink(id)}>
                {label}
              </button>
            ))}
          </div>
        )}
        {edits.length === 0 ? (
          !mayUpload ? (
            <div className="card empty">No videos to review yet. They&apos;ll appear here when MajorForm shares a cut with you.</div>
          ) : (
            !storageOn && <div className="card empty">No edits yet. Uploads turn on once video storage is connected.</div>
          )
        ) : shown.length === 0 ? (
          <div className="card empty">Nothing matches this filter.</div>
        ) : (
          <EditCards clientId={clientId} edits={shown} />
        )}
      </div>
      {drag && <div className="drop-overlay">Drop to upload</div>}
      {done && <UploadedDialog clientId={clientId} done={done} ideas={ideas} onClose={closeDone} />}
    </div>
  );
}
