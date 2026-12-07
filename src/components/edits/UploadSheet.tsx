"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { cancelUpload, finishUpload, startUpload } from "@/app/edit-actions";
import { fmtBytes, fmtTime } from "@/lib/constants";
import { Sheet } from "../Sheet";
import { useToast } from "../Toast";

type Meta = { durationSec: number | null; width: number | null; height: number | null; thumb: Blob | null; playable: boolean };

/** Reads duration and size from the file and grabs a poster frame, all in the browser. */
function readMeta(file: File): Promise<Meta> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    v.playsInline = true;
    let settled = false;
    const done = (m: Meta) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      v.onerror = v.onloadedmetadata = v.onseeked = null;
      // Detach the source before revoking so the probe never refetches a dead blob URL.
      v.removeAttribute("src");
      v.load();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      resolve(m);
    };
    const fail = () => done({ durationSec: null, width: null, height: null, thumb: null, playable: false });
    const timer = setTimeout(fail, 15000);
    v.onerror = fail;
    v.onloadedmetadata = () => {
      const dur = Number.isFinite(v.duration) ? v.duration : null;
      v.onseeked = () => {
        const w = Math.min(640, v.videoWidth || 640);
        const h = v.videoWidth ? Math.round((w * v.videoHeight) / v.videoWidth) : 360;
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        try {
          c.getContext("2d")!.drawImage(v, 0, 0, w, h);
          c.toBlob((b) => done({ durationSec: dur, width: v.videoWidth || null, height: v.videoHeight || null, thumb: b, playable: true }), "image/jpeg", 0.8);
        } catch {
          done({ durationSec: dur, width: v.videoWidth || null, height: v.videoHeight || null, thumb: null, playable: true });
        }
      };
      v.currentTime = Math.min(1, (dur ?? 2) / 4);
    };
    v.src = url;
  });
}

class NetworkError extends Error {}

function put(url: string, body: Blob, type: string, onProgress?: (f: number) => void, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("Content-Type", type);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(`Upload failed (${x.status})`)));
    x.onerror = () => reject(new NetworkError("Network error"));
    x.onabort = () => reject(new DOMException("Cancelled", "AbortError"));
    signal?.addEventListener("abort", () => x.abort());
    x.send(body);
  });
}

/** Direct to the bucket first; through the app if the browser is blocked (CORS) or the network drops. */
async function putWithFallback(t: { direct: string | null; proxy: string }, body: Blob, type: string, onProgress?: (f: number) => void, signal?: AbortSignal) {
  if (t.direct) {
    try {
      return await put(t.direct, body, type, onProgress, signal);
    } catch (e) {
      if (!(e instanceof NetworkError)) throw e;
      onProgress?.(0);
    }
  }
  return put(t.proxy, body, type, onProgress, signal);
}

export function UploadSheet({
  clientId,
  ideas,
  edit,
  defaultIdeaId,
  onClose,
}: {
  clientId: string;
  ideas: { id: string; title: string }[];
  /** Set when adding a new version to an existing edit. */
  edit?: { id: string; title: string; nextVersion: number };
  defaultIdeaId?: string | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [title, setTitle] = useState("");
  const [ideaId, setIdeaId] = useState<string>(defaultIdeaId ?? "");
  const [progress, setProgress] = useState<number | null>(null);
  const [phase, setPhase] = useState<"idle" | "reading" | "uploading" | "saving">("idle");
  const abort = useRef<AbortController | null>(null);
  const busy = phase !== "idle";

  const pick = async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("video/")) {
      toast("Choose a video file (MP4 works best)", "error");
      return;
    }
    setFile(f);
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ""));
    setPhase("reading");
    setMeta(await readMeta(f));
    setPhase("idle");
  };

  const upload = async () => {
    if (!file) return;
    setPhase("uploading");
    setProgress(0);
    const ctl = new AbortController();
    abort.current = ctl;
    const start = await startUpload({
      clientId,
      editId: edit?.id,
      title: edit ? undefined : title,
      ideaId: edit ? undefined : ideaId || null,
      fileName: file.name,
      contentType: file.type,
      sizeBytes: file.size,
      durationSec: meta?.durationSec ?? null,
      width: meta?.width ?? null,
      height: meta?.height ?? null,
      withThumb: Boolean(meta?.thumb),
    });
    if (!start.ok || !start.data) {
      toast(start.ok ? "Couldn't start the upload" : start.error, "error");
      setPhase("idle");
      setProgress(null);
      return;
    }
    const t = start.data;
    try {
      await putWithFallback(t.video, file, file.type, setProgress, ctl.signal);
      if (t.thumb && meta?.thumb) await putWithFallback(t.thumb, meta.thumb, "image/jpeg", undefined, ctl.signal).catch(() => {});
      setPhase("saving");
      const done = await finishUpload(t.versionId);
      if (!done.ok) throw new Error(done.error);
      toast(`v${t.number} uploaded`);
      onClose();
      router.push(`/c/${clientId}/edits/${t.editId}?v=${t.number}`);
      router.refresh();
    } catch (e) {
      await cancelUpload(t.versionId);
      const cancelled = e instanceof DOMException && e.name === "AbortError";
      toast(cancelled ? "Upload cancelled" : e instanceof Error ? e.message : "Upload failed", cancelled ? "info" : "error");
      setPhase("idle");
      setProgress(null);
    }
  };

  const close = () => {
    if (busy) abort.current?.abort();
    else onClose();
  };

  return (
    <Sheet
      title={edit ? `Upload v${edit.nextVersion}` : "Upload an edit"}
      onClose={close}
      footer={
        <div className="row" style={{ width: "100%" }}>
          <button type="button" className="btn" onClick={close}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" style={{ flex: 1 }} disabled={!file || busy || (!edit && !title.trim())} onClick={upload}>
            {phase === "uploading" ? `Uploading ${Math.round((progress ?? 0) * 100)}%` : phase === "saving" ? "Finishing…" : phase === "reading" ? "Reading file…" : "Upload"}
          </button>
        </div>
      }
    >
      <div className="stack">
        {edit && <p style={{ margin: 0, color: "var(--text-secondary)" }}>A new version of “{edit.title}”. Earlier versions and their comments stay available.</p>}
        <label className={`dropzone ${file ? "has-file" : ""}`}>
          <input type="file" accept="video/*" className="sr-only" disabled={busy} onChange={(e) => pick(e.target.files?.[0])} />
          {file ? (
            <>
              <strong style={{ wordBreak: "break-all" }}>{file.name}</strong>
              <span className="note">
                {fmtBytes(file.size)}
                {meta?.durationSec ? ` · ${fmtTime(meta.durationSec)}` : ""}
                {meta?.width ? ` · ${meta.width}×${meta.height}` : ""} · tap to change
              </span>
            </>
          ) : (
            <>
              <strong>Choose a video</strong>
              <span className="note">MP4 (H.264) plays everywhere. Up to 4 GB.</span>
            </>
          )}
        </label>
        {meta && !meta.playable && (
          <div className="banner warn">This browser can&apos;t play this file, so others may not either. Export as MP4 (H.264) if you can.</div>
        )}
        {progress != null && (
          <div className="q-progress" role="progressbar" aria-valuenow={Math.round(progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Upload progress">
            <div style={{ width: `${progress * 100}%` }} />
          </div>
        )}
        {!edit && (
          <>
            <div className="field">
              <label className="label" htmlFor="edit-title">Title</label>
              <input id="edit-title" className="input" value={title} disabled={busy} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Barista reel, first cut" />
            </div>
            <div className="field">
              <label className="label" htmlFor="edit-idea">Idea</label>
              <select id="edit-idea" className="select" value={ideaId} disabled={busy} onChange={(e) => setIdeaId(e.target.value)}>
                <option value="">Not linked to an idea</option>
                {ideas.map((i) => (
                  <option key={i.id} value={i.id}>{i.title}</option>
                ))}
              </select>
              <span className="note">Optional. You can link or unlink it later.</span>
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
}
