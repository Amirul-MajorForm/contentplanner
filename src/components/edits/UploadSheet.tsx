"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { isAbort, readMeta, uploadVideo, type Meta } from "./upload";
import { fmtBytes, fmtTime } from "@/lib/constants";
import { Sheet } from "../Sheet";
import { useToast } from "../Toast";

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
    setProgress(0);
    const ctl = new AbortController();
    abort.current = ctl;
    try {
      const t = await uploadVideo({
        clientId,
        file,
        meta,
        editId: edit?.id,
        title: edit ? undefined : title,
        ideaId: edit ? undefined : ideaId || null,
        onProgress: setProgress,
        onPhase: setPhase,
        signal: ctl.signal,
      });
      toast(`v${t.number} uploaded`);
      onClose();
      router.push(`/c/${clientId}/edits/${t.editId}?v=${t.number}`);
      router.refresh();
    } catch (e) {
      toast(isAbort(e) ? "Upload cancelled" : e instanceof Error ? e.message : "Upload failed", isAbort(e) ? "info" : "error");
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
