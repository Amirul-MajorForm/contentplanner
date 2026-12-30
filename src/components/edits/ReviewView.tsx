"use client";

import Link from "next/link";
import { MentionBox, MentionText, type MentionBoxHandle } from "../Mentions";
import { plainMentions, type MentionPerson } from "@/lib/mentions";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { EditStatus } from "@prisma/client";
import { addComment, deleteComment, deleteEdit, setCommentResolved, setEditStatus, updateEdit } from "@/app/edit-actions";
import { EDIT_STATUSES, EDIT_STATUS_LABEL, EDIT_STATUS_TONE, fmtBytes, fmtTime } from "@/lib/constants";
import { fmtAge, fmtDay, fmtStamp } from "@/lib/dates";
import { Avatar } from "../Avatar";
import { Icon } from "../Icon";
import { Sheet } from "../Sheet";
import { useRun } from "../strategy/common";
import { useToast } from "../Toast";
import type { Shape } from "@/lib/shapes";
import { frameAt, saveThumbnail } from "./upload";
import { VideoOverview, type Overview } from "./VideoOverview";
import { UploadSheet } from "./UploadSheet";

type Comment = {
  id: string;
  parentId: string | null;
  body: string;
  timeSec: number | null;
  annotation: Shape[] | null;
  internal: boolean;
  resolved: boolean;
  resolvedBy: string | null;
  createdAt: Date;
  user: { id: string; name: string; avatarColor: string | null; avatarIcon: string | null } | null;
};

export /** Who can be @-tagged, for the comment boxes deep in the review screen. */
const PeopleCtx = createContext<MentionPerson[]>([]);

type ReviewProps = {
  /** Who can be @-tagged in comments. */
  people: MentionPerson[];
  clientId: string;
  meId: string;
  /** False for client logins: review, comment and approve only. */
  isTeam: boolean;
  ideas: { id: string; title: string }[];
  edit: {
    id: string;
    title: string;
    status: EditStatus;
    idea: { id: string; title: string } | null;
    sharedWithClient: boolean;
    overview: Overview;
    approvedVersionId: string | null;
    approvedAt: Date | null;
    approvedBy: string | null;
    versions: { id: string; number: number; fileName: string; createdAt: Date; by: string | null; comments: number }[];
    version: {
      id: string;
      number: number;
      fileName: string;
      sizeBytes: number;
      durationSec: number | null;
      width: number | null;
      height: number | null;
      url: string;
      thumbUrl: string | null;
      thumbTimeSec: number | null;
      /** Same-origin copy of the video, for grabbing frames. */
      frameUrl: string;
    };
    comments: Comment[];
  };
};

/** True when the key belongs to a field. Sliders and checkboxes keep only their arrow keys. */
const typing = (t: EventTarget | null, key: string) => {
  const el = t as HTMLElement | null;
  if (el instanceof HTMLInputElement && (el.type === "range" || el.type === "checkbox")) return key.startsWith("Arrow");
  return !!el?.closest?.("input, textarea, select, [contenteditable]");
};

export function ReviewView({ clientId, meId, isTeam, ideas, edit, people }: ReviewProps) {
  const router = useRouter();
  const v = edit.version;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(0);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [upload, setUpload] = useState(false);
  const [details, setDetails] = useState(false);
  const [tool, setTool] = useState<Shape["t"] | null>(null);
  const [draft, setDraft] = useState<Shape[]>([]);
  const [paused, setPaused] = useState(true);
  const [thumbBusy, setThumbBusy] = useState(false);
  // Quick comment pinned to the playhead, opened from the callout above the scrubber.
  const [quickAt, setQuickAt] = useState<number | null>(null);
  const toast = useToast();
  const statusRun = useRun();
  // Optimistic only while the change is in flight; otherwise always the server's value.
  const [optimistic, setOptimistic] = useState<EditStatus | null>(null);
  const status = statusRun.pending && optimistic ? optimistic : edit.status;
  const latest = edit.versions[0];
  const isLatest = v.number === latest.number;
  const approvedNumber = edit.versions.find((x) => x.id === edit.approvedVersionId)?.number ?? null;

  // Signed URLs change on every server render; keep the first one per version so
  // refreshing comments doesn't reload the video and lose your place.
  const src = useRef<{ id: string; url: string; poster: string | null } | null>(null);
  if (src.current?.id !== v.id) src.current = { id: v.id, url: v.url, poster: v.thumbUrl };

  const seek = useCallback((t: number, play = false) => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = Math.max(0, Math.min(t, el.duration || t));
    if (play) el.play().catch(() => {});
  }, []);

  // Show a comment's drawing while paused on its moment.
  const active = edit.comments.find((c) => c.id === activeId);
  const shown =
    tool || draft.length
      ? draft
      : paused && active?.annotation?.length && active.timeSec != null && Math.abs(time - active.timeSec) < 0.35
        ? active.annotation
        : null;

  const setThumb = async () => {
    const el = videoRef.current;
    if (!el) return;
    el.pause();
    const at = el.currentTime;
    setThumbBusy(true);
    try {
      const blob = await frameAt(v.frameUrl, at);
      if (!blob) return toast("Couldn't read that frame", "error");
      const r = await saveThumbnail(v.id, blob, at);
      if (!r.ok) return toast(r.error, "error");
      toast(`Thumbnail set to the frame at ${fmtTime(at)}`);
      router.refresh();
    } finally {
      setThumbBusy(false);
    }
  };

  const goVersion = (n: number) => router.push(`/c/${clientId}/edits/${edit.id}?v=${n}`, { scroll: false });

  return (
    <PeopleCtx.Provider value={people}>
    <>
      <header className="header review-header">
        <div className="header-row">
          <Link href={edit.idea ? `/c/${clientId}/ideas/${edit.idea.id}?tab=cuts` : `/c/${clientId}/edits`} className="icon-btn alt" aria-label="Back">
            <Icon name="back" size={20} />
          </Link>
          <div className="header-title">
            <h1>{edit.title}</h1>
            <div className="sub">
              {edit.idea ? (
                <Link href={`/c/${clientId}/ideas/${edit.idea.id}`} style={{ color: "var(--accent)", fontWeight: 600 }}>
                  {edit.idea.title}
                </Link>
              ) : (
                <span>Not linked to an idea</span>
              )}
              <span className="only-desktop">· {v.fileName} · {fmtBytes(v.sizeBytes)}</span>
            </div>
          </div>
          {isTeam && (
            <>
              <button type="button" className="btn only-desktop" onClick={() => setDetails(true)}>Details</button>
              <button type="button" className="icon-btn alt only-mobile" onClick={() => setDetails(true)} aria-label="Details">
                <Icon name="menu" size={20} />
              </button>
            </>
          )}
        </div>
        <div className="review-bar">
          <label className="sr-only" htmlFor="version">Version</label>
          <select id="version" className="select review-select" value={v.number} onChange={(e) => goVersion(Number(e.target.value))}>
            {edit.versions.map((x) => (
              <option key={x.id} value={x.number}>
                v{x.number}
                {x.number === latest.number ? " (latest)" : ""}
                {x.id === edit.approvedVersionId ? " · approved" : ""} · {x.comments} comment{x.comments === 1 ? "" : "s"}
              </option>
            ))}
          </select>
          {isTeam ? (
          <>
          <label className="sr-only" htmlFor="status">Status</label>
          <select
            id="status"
            className={`select review-select status-select tone-${EDIT_STATUS_TONE[status]}`}
            value={status}
            disabled={statusRun.pending}
            onChange={(e) => {
              const next = e.target.value as EditStatus;
              setOptimistic(next);
              statusRun.run(() => setEditStatus(edit.id, next, v.id));
            }}
          >
            {EDIT_STATUSES.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
          <button type="button" className="btn" onClick={() => setUpload(true)}>
            <Icon name="up" size={12} /> New version
          </button>
          <button type="button" className="btn" disabled={thumbBusy} onClick={setThumb} title="Use the paused frame as this video's thumbnail">
            <Icon name="image" size={14} /> {thumbBusy ? "Saving…" : "Set as thumbnail"}
          </button>
          {!edit.sharedWithClient && <span className="pill pill-ended" title="Turn on in Details">Hidden from client</span>}
          </>
          ) : (
            <>
              <span className={`pill pill-${EDIT_STATUS_TONE[status]} review-pill`}>{EDIT_STATUS_LABEL[status]}</span>
              {isLatest && status !== "changes_requested" && !(edit.status === "approved" && edit.approvedVersionId === v.id) && (
                <button
                  type="button"
                  className="btn"
                  disabled={statusRun.pending}
                  onClick={() => {
                    setOptimistic("changes_requested");
                    statusRun.run(() => setEditStatus(edit.id, "changes_requested", v.id), () => document.getElementById("new-comment")?.focus(), "Marked as changes requested. Leave a comment at each moment you'd like changed.");
                  }}
                >
                  Request changes
                </button>
              )}
            </>
          )}
          {!(edit.status === "approved" && edit.approvedVersionId === v.id) && (isTeam || isLatest) && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={statusRun.pending}
              onClick={() => statusRun.run(() => setEditStatus(edit.id, "approved", v.id), () => navigator.vibrate?.(10), `v${v.number} approved`)}
            >
              <Icon name="check" /> Approve v{v.number}
            </button>
          )}
        </div>
        {edit.status === "approved" && approvedNumber != null && (
          <div className="banner ok" style={{ marginTop: 10 }}>
            v{approvedNumber} approved{edit.approvedBy ? ` by ${edit.approvedBy}` : ""}
            {edit.approvedAt ? ` · ${fmtDay(edit.approvedAt)}` : ""}
          </div>
        )}
        {!isLatest && (
          <div className="banner info" style={{ marginTop: 10 }}>
            You&apos;re viewing v{v.number}. A newer version exists.
            <button type="button" className="btn" onClick={() => goVersion(latest.number)}>Go to v{latest.number}</button>
          </div>
        )}
      </header>

      <div className="review">
        <div className="review-main">
        <Player
          videoRef={videoRef}
          src={src.current.url}
          poster={src.current.poster}
          durationHint={v.durationSec}
          comments={edit.comments.filter((c) => !c.parentId && c.timeSec != null)}
          onTime={setTime}
          onPlayState={setPaused}
          tool={tool}
          shapes={shown}
          onShape={(sh) => setDraft((d) => [...d, sh])}
          quickOpen={quickAt != null}
          onQuick={(at) => {
            videoRef.current?.pause();
            setQuickAt(at);
          }}
          quick={
            quickAt != null && (
              <QuickComment key={quickAt} versionId={v.id} isTeam={isTeam} at={quickAt} onClose={() => setQuickAt(null)} />
            )
          }
          onMarker={(c) => {
            setActiveId(c.id);
            if (c.annotation?.length) videoRef.current?.pause();
            seek(c.timeSec ?? 0);
            document.getElementById(`c-${c.id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
          }}
        />
        <VideoOverview clientId={clientId} editId={edit.id} overview={edit.overview} isTeam={isTeam} onLinkIdea={isTeam ? () => setDetails(true) : undefined} />
        </div>
        <Comments
          key={v.id}
          versionId={v.id}
          meId={meId}
          comments={edit.comments}
          isTeam={isTeam}
          time={time}
          activeId={activeId}
          onSeek={(c) => {
            setActiveId(c.id);
            if (c.annotation?.length) videoRef.current?.pause();
            seek(c.timeSec ?? 0);
            // Below desktop the player scrolls away; bring it back so the moment (and drawing) is visible.
            const player = document.querySelector(".player");
            const r = player?.getBoundingClientRect();
            if (r && (r.top < 0 || r.bottom > window.innerHeight)) player?.scrollIntoView({ block: "start", behavior: "smooth" });
          }}
          tool={tool}
          setTool={(t) => {
            setTool(t);
            if (t) setActiveId(null);
          }}
          draft={draft}
          clearDraft={() => setDraft([])}
          undoDraft={() => setDraft((d) => d.slice(0, -1))}
          pause={() => videoRef.current?.pause()}
          currentTime={() => videoRef.current?.currentTime ?? time}
        />
      </div>

      {upload && (
        <UploadSheet clientId={clientId} ideas={ideas} edit={{ id: edit.id, title: edit.title, nextVersion: latest.number + 1 }} onClose={() => setUpload(false)} />
      )}
      {details && <DetailsSheet clientId={clientId} edit={edit} ideas={ideas} onClose={() => setDetails(false)} />}
    </>
    </PeopleCtx.Provider>
  );
}

// ==========================================================================
// Player
// ==========================================================================

function Player({
  videoRef,
  src,
  poster,
  durationHint,
  comments,
  onTime,
  onPlayState,
  onMarker,
  tool,
  shapes,
  onShape,
  onQuick,
  quickOpen,
  quick,
}: {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  src: string;
  poster: string | null;
  durationHint: number | null;
  comments: Comment[];
  onTime: (t: number) => void;
  onPlayState: (paused: boolean) => void;
  onMarker: (c: Comment) => void;
  tool: Shape["t"] | null;
  shapes: Shape[] | null;
  onShape: (s: Shape) => void;
  onQuick: (at: number) => void;
  quickOpen: boolean;
  quick: React.ReactNode;
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(durationHint ?? 0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [hover, setHover] = useState<number | null>(null);
  const [error, setError] = useState(false);
  const dragging = useRef(false);

  useEffect(() => {
    try {
      const vol = Number(localStorage.getItem("cl-volume"));
      if (vol >= 0 && vol <= 1 && localStorage.getItem("cl-volume") !== null) setVolume(vol);
    } catch {}
  }, []);
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.volume = volume;
    el.muted = muted;
    el.playbackRate = rate;
    try {
      localStorage.setItem("cl-volume", String(volume));
    } catch {}
  }, [volume, muted, rate, videoRef]);

  const toggle = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  }, [videoRef]);

  const fullscreen = useCallback(() => {
    const el = wrap.current as (HTMLDivElement & { webkitRequestFullscreen?: () => void }) | null;
    const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) return void document.exitFullscreen();
    if (el?.requestFullscreen) el.requestFullscreen().catch(() => video?.webkitEnterFullscreen?.());
    else video?.webkitEnterFullscreen?.();
  }, [videoRef]);

  // Keyboard: space/k play, arrows ±5s (shift ±1s), ,/. frame step, m mute, f fullscreen.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target, e.key)) return;
      const el = videoRef.current;
      if (!el) return;
      const step = (s: number) => (el.currentTime = Math.max(0, Math.min(el.duration || 0, el.currentTime + s)));
      if (e.key === " " || e.key === "k") {
        e.preventDefault();
        toggle();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        step(e.shiftKey ? 1 : 5);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        step(e.shiftKey ? -1 : -5);
      } else if (e.key === ".") {
        el.pause();
        step(1 / 30);
      } else if (e.key === ",") {
        el.pause();
        step(-1 / 30);
      } else if (e.key === "m") setMuted((m) => !m);
      else if (e.key === "f") fullscreen();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [toggle, fullscreen, videoRef]);

  const posFrom = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * (dur || 0);
  };
  const seekTo = (s: number) => {
    const el = videoRef.current;
    if (el) el.currentTime = s;
    setT(s);
  };

  const pct = (s: number) => `${dur ? (s / dur) * 100 : 0}%`;

  return (
    <div className="player" ref={wrap}>
      <div className="player-stage" onClick={tool ? undefined : toggle}>
        <video
          ref={videoRef}
          src={src}
          poster={poster ?? undefined}
          preload="metadata"
          playsInline
          onPlay={() => {
            setPlaying(true);
            onPlayState(false);
          }}
          onPause={() => {
            setPlaying(false);
            onPlayState(true);
          }}
          onLoadedMetadata={(e) => {
            setDur(e.currentTarget.duration || durationHint || 0);
            setError(false);
          }}
          onTimeUpdate={(e) => {
            if (dragging.current) return;
            setT(e.currentTarget.currentTime);
            onTime(e.currentTarget.currentTime);
          }}
          onSeeked={(e) => onTime(e.currentTarget.currentTime)}
          onProgress={(e) => {
            const b = e.currentTarget.buffered;
            if (b.length) setBuffered(b.end(b.length - 1));
          }}
          onError={() => setError(true)}
        />
        <Annotations videoRef={videoRef} tool={tool} shapes={shapes} onShape={onShape} />
        {!playing && !error && !tool && !shapes?.length && (
          <span className="big-play" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z" /></svg>
          </span>
        )}
        {error && <div className="player-error">This video can&apos;t play in this browser. Ask for an MP4 (H.264) export.</div>}
      </div>

      <div className="player-bar">
        <div
          className="scrub"
          ref={track}
          role="slider"
          tabIndex={0}
          aria-label="Seek"
          aria-valuemin={0}
          aria-valuemax={Math.round(dur)}
          aria-valuenow={Math.round(t)}
          aria-valuetext={`${fmtTime(t)} of ${fmtTime(dur)}`}
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            seekTo(posFrom(e.clientX));
          }}
          onPointerMove={(e) => {
            setHover(posFrom(e.clientX));
            if (dragging.current) seekTo(posFrom(e.clientX));
          }}
          onPointerUp={(e) => {
            dragging.current = false;
            seekTo(posFrom(e.clientX));
            onTime(posFrom(e.clientX));
          }}
          onPointerLeave={() => setHover(null)}
        >
          <div className="scrub-track">
            <div className="scrub-buffer" style={{ width: pct(buffered) }} />
            <div className="scrub-fill" style={{ width: pct(t) }} />
          </div>
          <div className="scrub-head" style={{ left: pct(t) }} />
          {!playing && !tool && !quickOpen && !error && dur > 0 && t > 0.05 && (
            <button
              type="button"
              className="scrub-callout"
              style={{ left: `clamp(70px, ${pct(t)}, calc(100% - 70px))` }}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onQuick(t);
              }}
            >
              <Icon name="plus" size={14} /> Comment at {fmtTime(t)}
            </button>
          )}
          {hover != null && (
            <span className="scrub-tip" style={{ left: pct(hover) }}>
              {fmtTime(hover)}
            </span>
          )}
          {comments.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`marker ${c.resolved ? "done" : ""}`}
              style={{ left: pct(c.timeSec ?? 0) }}
              title={`${fmtTime(c.timeSec)} · ${c.user?.name ?? "Someone"}: ${plainMentions(c.body).slice(0, 80)}`}
              aria-label={`Comment at ${fmtTime(c.timeSec)}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onMarker(c);
              }}
            />
          ))}
        </div>
        <div className="player-controls">
          <button type="button" className="pc-btn" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
            {playing ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /></svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>
            )}
          </button>
          <button type="button" className="pc-btn" onClick={() => seekTo(Math.max(0, t - 5))} aria-label="Back 5 seconds">
            <span style={{ fontSize: 11, fontWeight: 700 }}>-5</span>
          </button>
          <button type="button" className="pc-btn" onClick={() => seekTo(Math.min(dur, t + 5))} aria-label="Forward 5 seconds">
            <span style={{ fontSize: 11, fontWeight: 700 }}>+5</span>
          </button>
          <span className="pc-time">
            {fmtTime(t)} / {fmtTime(dur)}
          </span>
          <div className="pc-vol">
            <button type="button" className="pc-btn" onClick={() => setMuted((m) => !m)} aria-label={muted || volume === 0 ? "Unmute" : "Mute"}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
                {muted || volume === 0 ? <path d="M16 9.5l5 5M21 9.5l-5 5" /> : <path d={volume > 0.5 ? "M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" : "M15.5 8.5a5 5 0 0 1 0 7"} />}
              </svg>
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              aria-label="Volume"
              onChange={(e) => {
                setVolume(Number(e.target.value));
                setMuted(Number(e.target.value) === 0);
              }}
            />
          </div>
          <label className="sr-only" htmlFor="rate">Playback speed</label>
          <select id="rate" className="pc-rate" value={rate} onChange={(e) => setRate(Number(e.target.value))}>
            {[0.5, 1, 1.5, 2].map((r) => (
              <option key={r} value={r}>{r}×</option>
            ))}
          </select>
          <button type="button" className="pc-btn" onClick={fullscreen} aria-label="Fullscreen">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
            </svg>
          </button>
        </div>
        {quick}
      </div>
    </div>
  );
}

/** One-line composer inside the player bar, so a comment can be left right where you scrubbed. */
function QuickComment({ versionId, isTeam, at, onClose }: { versionId: string; isTeam: boolean; at: number; onClose: () => void }) {
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const post = useRun();
  const submit = () => {
    if (!body.trim() || post.pending) return;
    post.run(() => addComment(versionId, { body, timeSec: at, parentId: null, annotation: null, internal: isTeam && internal }), onClose);
  };
  return (
    <form
      className="quick-comment"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="qc-row">
        <span className="qc-at">{fmtTime(at)}</span>
        <label className="sr-only" htmlFor="quick-comment">Comment at {fmtTime(at)}</label>
        <input
          id="quick-comment"
          className="qc-input"
          autoFocus
          autoComplete="off"
          enterKeyHint="send"
          value={body}
          placeholder={internal ? "Team-only note…" : "What should change here?"}
          onChange={(e) => setBody(e.target.value)}
        />
        <button type="submit" className="qc-send" disabled={post.pending || !body.trim()} aria-label="Post comment">
          <Icon name="send" size={16} />
        </button>
      </div>
      <div className="qc-foot">
        {isTeam ? (
          <label className="pin">
            <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} /> Team only
          </label>
        ) : (
          <span />
        )}
        <button type="button" className="qc-cancel" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}

// ==========================================================================
// Comments
// ==========================================================================

function Comments({
  versionId,
  meId,
  comments,
  isTeam,
  time,
  activeId,
  onSeek,
  pause,
  currentTime,
  tool,
  setTool,
  draft,
  clearDraft,
  undoDraft,
}: {
  versionId: string;
  meId: string;
  comments: Comment[];
  isTeam: boolean;
  time: number;
  activeId: string | null;
  onSeek: (c: Comment) => void;
  pause: () => void;
  currentTime: () => number;
  tool: Shape["t"] | null;
  setTool: (t: Shape["t"] | null) => void;
  draft: Shape[];
  clearDraft: () => void;
  undoDraft: () => void;
}) {
  const [body, setBody] = useState("");
  const box = useRef<MentionBoxHandle>(null);
  const people = useContext(PeopleCtx);
  const [pinTime, setPinTime] = useState(true);
  const [internal, setInternal] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const post = useRun();

  const { threads, replies } = useMemo(() => {
    const replies: Record<string, Comment[]> = {};
    for (const c of comments) if (c.parentId) (replies[c.parentId] ??= []).push(c);
    const threads = comments
      .filter((c) => !c.parentId)
      .sort((a, b) => (a.timeSec ?? Infinity) - (b.timeSec ?? Infinity) || +new Date(a.createdAt) - +new Date(b.createdAt));
    return { threads, replies };
  }, [comments]);
  const open = threads.filter((c) => !c.resolved).length;
  const shown = threads.filter((c) => showResolved || !c.resolved);
  const stamp = at ?? time;
  const drawing = draft.length > 0;

  const pickTool = (t: Shape["t"]) => {
    if (tool === t) return setTool(null);
    pause();
    if (at == null || !drawing) setAt(currentTime());
    setPinTime(true);
    setTool(t);
  };

  const submit = () => {
    const text = box.current?.value().trim();
    if (!text) return;
    post.run(
      () =>
        addComment(versionId, {
          body: text,
          timeSec: pinTime || drawing ? stamp : null,
          parentId: null,
          annotation: drawing ? draft : null,
          internal: isTeam && internal,
        }),
      () => {
        box.current?.clear();
        setInternal(false);
        setAt(null);
        setTool(null);
        clearDraft();
      },
    );
  };

  return (
    <aside className="comments card" aria-label="Comments">
      <div className="comments-head">
        <h2>
          Comments <span className="muted">{open} open</span>
        </h2>
        <button type="button" className="btn-link" onClick={() => setShowResolved((s) => !s)}>
          {showResolved ? "Hide resolved" : `Show resolved (${threads.length - open})`}
        </button>
      </div>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className="sr-only" htmlFor="new-comment">New comment</label>
        <MentionBox
          ref={box}
          id="new-comment"
          people={internal ? people.filter((p) => !p.isClient) : people}
          placeholder={internal ? "Team-only note (the client won't see this)… Type @ to tag" : "Leave a comment… Type @ to tag someone"}
          onFocus={() => {
            pause();
            if (!drawing) setAt(currentTime());
          }}
          onTextChange={setBody}
          onSubmit={submit}
        />
        <div className="draw-tools" role="group" aria-label="Draw on the frame">
          <button type="button" className="chip" aria-pressed={tool === "arrow"} onClick={() => pickTool("arrow")}>
            <ArrowGlyph /> Arrow
          </button>
          <button type="button" className="chip" aria-pressed={tool === "box"} onClick={() => pickTool("box")}>
            <BoxGlyph /> Box
          </button>
          {drawing && (
            <>
              <button type="button" className="btn-link" onClick={undoDraft}>Undo</button>
              <button
                type="button"
                className="btn-link"
                onClick={() => {
                  clearDraft();
                  setTool(null);
                }}
              >
                Clear
              </button>
            </>
          )}
          {tool && <span className="note draw-hint">Drag on the video to draw</span>}
        </div>
        <div className="row">
          <label className="pin">
            <input type="checkbox" checked={pinTime || drawing} disabled={drawing} onChange={(e) => setPinTime(e.target.checked)} />
            at <span className="tc">{fmtTime(stamp)}</span>
            {drawing && <span className="note">· {draft.length} drawing{draft.length === 1 ? "" : "s"}</span>}
          </label>
          {isTeam && (
            <label className="pin" title="Team-only notes are never shown to the client">
              <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
              Team only
            </label>
          )}
          <button type="submit" className="btn btn-primary" style={{ marginLeft: "auto" }} disabled={post.pending || !body.trim()}>
            {post.pending ? "Posting…" : "Comment"}
          </button>
        </div>
      </form>

      <div className="thread-list">
        {shown.length === 0 && (
          <div className="note" style={{ padding: "16px 4px" }}>
            {threads.length ? "Everything is resolved." : "No comments on this version yet. Pause anywhere and leave one."}
          </div>
        )}
        {shown.map((c) => (
          <Thread key={c.id} c={c} replies={replies[c.id] ?? []} versionId={versionId} meId={meId} active={activeId === c.id} onSeek={() => onSeek(c)} />
        ))}
      </div>
    </aside>
  );
}

function Thread({
  c,
  replies,
  versionId,
  meId,
  active,
  onSeek,
}: {
  c: Comment;
  replies: Comment[];
  versionId: string;
  meId: string;
  active: boolean;
  onSeek: () => void;
}) {
  const [replying, setReplying] = useState(false);
  const [reply, setReply] = useState("");
  const box = useRef<MentionBoxHandle>(null);
  const people = useContext(PeopleCtx);
  const act = useRun();
  const send = () => {
    const text = box.current?.value().trim();
    if (!text) return;
    act.run(
      () => addComment(versionId, { body: text, timeSec: null, parentId: c.id }),
      () => {
        box.current?.clear();
        setReplying(false);
      },
    );
  };

  return (
    <article id={`c-${c.id}`} className={`thread ${c.resolved ? "resolved" : ""} ${active ? "active" : ""} ${c.internal ? "internal" : ""}`}>
      {c.internal && <span className="internal-tag">Team only</span>}
      <CommentBody c={c} meId={meId} onSeek={c.timeSec != null ? onSeek : undefined} />
      {replies.map((r) => (
        <div key={r.id} className="reply">
          <CommentBody c={r} meId={meId} />
        </div>
      ))}
      {replying ? (
        <form
          className="reply"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <label className="sr-only" htmlFor={`reply-${c.id}`}>Reply</label>
          <MentionBox
            ref={box}
            id={`reply-${c.id}`}
            people={c.internal ? people.filter((p) => !p.isClient) : people}
            autoFocus
            placeholder="Reply… Type @ to tag someone"
            onTextChange={setReply}
            onSubmit={send}
            onEscape={() => setReplying(false)}
          />
          <div className="row" style={{ marginTop: 6 }}>
            <button type="submit" className="btn btn-primary" disabled={act.pending || !reply.trim()}>Reply</button>
            <button type="button" className="btn" onClick={() => setReplying(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="thread-actions">
          <button type="button" className="btn-link" onClick={() => setReplying(true)}>Reply</button>
          <button type="button" className="btn-link" disabled={act.pending} onClick={() => act.run(() => setCommentResolved(c.id, !c.resolved))}>
            {c.resolved ? "Reopen" : "Resolve"}
          </button>
          {c.resolved && c.resolvedBy && <span className="note">Resolved by {c.resolvedBy}</span>}
        </div>
      )}
    </article>
  );
}

function CommentBody({ c, meId, onSeek }: { c: Comment; meId: string; onSeek?: () => void }) {
  const del = useRun();
  const name = c.user?.name ?? "Someone";
  return (
    <div className="cmt">
      <Avatar user={c.user ?? { id: "", name }} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="cmt-head">
          <strong>{name}</strong>
          <time className="note" dateTime={new Date(c.createdAt).toISOString()} title={fmtAge(c.createdAt)}>{fmtStamp(c.createdAt)}</time>
          {c.user?.id === meId && (
            <button type="button" className="btn-link cmt-del" disabled={del.pending} onClick={() => del.run(() => deleteComment(c.id))} aria-label="Delete comment">
              <Icon name="trash" size={14} />
            </button>
          )}
        </div>
        <div className="cmt-text">
          {onSeek && (
            <button type="button" className="tc" onClick={onSeek}>
              {fmtTime(c.timeSec)}
            </button>
          )}
          {c.annotation?.length ? (
            <button type="button" className="annot-tag" onClick={onSeek} title="Show the drawing on the video">
              <ArrowGlyph /> Drawing
            </button>
          ) : null}{" "}
          <MentionText body={c.body} meId={meId} />
        </div>
      </div>
    </div>
  );
}

// ==========================================================================
// Details: rename, link to an idea, delete
// ==========================================================================

function DetailsSheet({
  clientId,
  edit,
  ideas,
  onClose,
}: {
  clientId: string;
  edit: ReviewProps["edit"];
  ideas: { id: string; title: string }[];
  onClose: () => void;
}) {
  const [title, setTitle] = useState(edit.title);
  const [ideaId, setIdeaId] = useState(edit.idea?.id ?? "");
  const [shared, setShared] = useState(edit.sharedWithClient);
  const [confirm, setConfirm] = useState(false);
  const save = useRun();
  const del = useRun();
  const router = useRouter();
  return (
    <Sheet
      title="Edit details"
      onClose={onClose}
      footer={
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={save.pending || !title.trim()}
          onClick={() => save.run(() => updateEdit(edit.id, { title, ideaId: ideaId || null, sharedWithClient: shared }), onClose, "Saved")}
        >
          Save
        </button>
      }
    >
      <div className="stack">
        <div className="field">
          <label className="label" htmlFor="d-title">Title</label>
          <input id="d-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label className="label" htmlFor="d-idea">Idea</label>
          <select id="d-idea" className="select" value={ideaId} onChange={(e) => setIdeaId(e.target.value)}>
            <option value="">Not linked to an idea</option>
            {ideas.map((i) => (
              <option key={i.id} value={i.id}>{i.title}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <span className="label">Versions</span>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.6 }}>
            {edit.versions.map((x) => (
              <li key={x.id}>
                v{x.number} · {x.fileName} · {fmtDay(x.createdAt)}
                {x.by ? ` · ${x.by}` : ""}
                {x.id === edit.approvedVersionId ? " · approved" : ""}
              </li>
            ))}
          </ul>
        </div>
        <label className="card card-pad share-toggle">
          <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
          <span>
            <strong>Visible to the client</strong>
            <span className="note">Their logins can watch, comment and approve. Team-only comments stay hidden either way.</span>
          </span>
        </label>
        <div className="field">
          <span className="label">Thumbnail</span>
          <span className="note">
            {edit.version.thumbTimeSec != null ? `v${edit.version.number}: frame at ${fmtTime(edit.version.thumbTimeSec)}. ` : ""}
            Pause on any frame and press “Set as thumbnail” to change it.
          </span>
        </div>
        <div className="card card-pad stack" style={{ gap: 8 }}>
          <span className="label">Status</span>
          <span className={`pill pill-${EDIT_STATUS_TONE[edit.status]}`} style={{ alignSelf: "flex-start" }}>{EDIT_STATUS_LABEL[edit.status]}</span>
          <span className="note">Uploading a new version moves the edit back to In review.</span>
        </div>
        {confirm ? (
          <div className="banner warn" style={{ flexDirection: "column", alignItems: "stretch" }}>
            Delete this edit, all {edit.versions.length} version{edit.versions.length === 1 ? "" : "s"} and their comments? This can&apos;t be undone.
            <div className="row">
              <button
                type="button"
                className="btn btn-danger"
                disabled={del.pending}
                onClick={() => del.run(() => deleteEdit(edit.id), () => router.push(`/c/${clientId}/edits`), "Edit deleted")}
              >
                Delete for good
              </button>
              <button type="button" className="btn" onClick={() => setConfirm(false)}>Keep it</button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn-link" style={{ color: "var(--bad)", alignSelf: "flex-start" }} onClick={() => setConfirm(true)}>
            Delete edit
          </button>
        )}
      </div>
    </Sheet>
  );
}

// ==========================================================================
// Drawing layer: arrows and boxes over the video frame
// ==========================================================================

const INK = "#ff2e63";

function ArrowGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 19L19 5M10 5h9v9" />
    </svg>
  );
}
function BoxGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <rect x="4" y="6" width="16" height="12" rx="2" />
    </svg>
  );
}

function ShapeSvg({ s, w, h }: { s: Shape; w: number; h: number }) {
  const x1 = s.x1 * w, y1 = s.y1 * h, x2 = s.x2 * w, y2 = s.y2 * h;
  const sw = Math.max(3, Math.min(w, h) / 160);
  if (s.t === "box") {
    return (
      <rect
        x={Math.min(x1, x2)}
        y={Math.min(y1, y2)}
        width={Math.abs(x2 - x1)}
        height={Math.abs(y2 - y1)}
        rx={4}
        fill="rgba(255, 46, 99, 0.08)"
        stroke={INK}
        strokeWidth={sw}
      />
    );
  }
  const a = Math.atan2(y2 - y1, x2 - x1);
  const head = Math.max(14, sw * 4.5);
  const p = (ang: number) => `${x2 - head * Math.cos(a + ang)},${y2 - head * Math.sin(a + ang)}`;
  // Stop the line short of the tip so the head stays sharp.
  const lx = x2 - head * 0.6 * Math.cos(a), ly = y2 - head * 0.6 * Math.sin(a);
  return (
    <g>
      <line x1={x1} y1={y1} x2={lx} y2={ly} stroke={INK} strokeWidth={sw} strokeLinecap="round" />
      <polygon points={`${x2},${y2} ${p(0.45)} ${p(-0.45)}`} fill={INK} />
    </g>
  );
}

function Annotations({
  videoRef,
  tool,
  shapes,
  onShape,
}: {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  tool: Shape["t"] | null;
  shapes: Shape[] | null;
  onShape: (s: Shape) => void;
}) {
  // The picture inside the <video> box (it letterboxes), so drawings line up with the frame at any size.
  const [box, setBox] = useState<{ l: number; t: number; w: number; h: number } | null>(null);
  const [temp, setTemp] = useState<Shape | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    const measure = () => {
      const ew = el.clientWidth, eh = el.clientHeight;
      const ar = el.videoWidth && el.videoHeight ? el.videoWidth / el.videoHeight : ew / eh;
      if (!ew || !eh) return;
      const w = ew / eh > ar ? eh * ar : ew;
      const h = ew / eh > ar ? eh : ew / ar;
      setBox({ l: el.offsetLeft + (ew - w) / 2, t: el.offsetTop + (eh - h) / 2, w, h });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.addEventListener("loadedmetadata", measure);
    document.addEventListener("fullscreenchange", measure);
    return () => {
      ro.disconnect();
      el.removeEventListener("loadedmetadata", measure);
      document.removeEventListener("fullscreenchange", measure);
    };
  }, [videoRef]);

  if (!box || (!tool && !shapes?.length)) return null;
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  const at = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };
  const all = [...(shapes ?? []), ...(temp ? [temp] : [])];

  return (
    <svg
      className={`annot${tool ? " drawing" : ""}`}
      style={{ left: box.l, top: box.t, width: box.w, height: box.h }}
      width={box.w}
      height={box.h}
      aria-hidden={!tool}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        if (!tool) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const p = at(e);
        start.current = p;
        setTemp({ t: tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y });
      }}
      onPointerMove={(e) => {
        if (!tool || !start.current) return;
        const p = at(e);
        setTemp({ t: tool, x1: start.current.x, y1: start.current.y, x2: p.x, y2: p.y });
      }}
      onPointerUp={() => {
        if (temp && Math.hypot(temp.x2 - temp.x1, temp.y2 - temp.y1) > 0.02) onShape(temp);
        start.current = null;
        setTemp(null);
      }}
    >
      <defs>
        <filter id="annot-shadow" x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow dx="0" dy="0" stdDeviation="1.2" floodColor="#000" floodOpacity="0.6" />
        </filter>
      </defs>
      <g filter="url(#annot-shadow)">
        {all.map((sh, i) => (
          <ShapeSvg key={i} s={sh} w={box.w} h={box.h} />
        ))}
      </g>
    </svg>
  );
}
