"use client";

import { cancelUpload, finishUpload, startUpload } from "@/app/edit-actions";

export type Meta = { durationSec: number | null; width: number | null; height: number | null; thumb: Blob | null; playable: boolean };

/** Reads duration and size from the file and grabs a poster frame, all in the browser. */
export function readMeta(file: File): Promise<Meta> {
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

export type UploadPhase = "uploading" | "saving";

/**
 * Uploads one video (and its poster frame) end to end: creates the edit or version,
 * sends the bytes, then marks it uploaded. Cleans up the pending version on failure or cancel.
 */
export async function uploadVideo(opts: {
  clientId: string;
  file: File;
  meta: Meta | null;
  editId?: string;
  title?: string;
  ideaId?: string | null;
  onProgress?: (f: number) => void;
  onPhase?: (p: UploadPhase) => void;
  signal?: AbortSignal;
}) {
  const { file, meta } = opts;
  opts.onPhase?.("uploading");
  const start = await startUpload({
    clientId: opts.clientId,
    editId: opts.editId,
    title: opts.title,
    ideaId: opts.ideaId,
    fileName: file.name,
    contentType: file.type,
    sizeBytes: file.size,
    durationSec: meta?.durationSec ?? null,
    width: meta?.width ?? null,
    height: meta?.height ?? null,
    withThumb: Boolean(meta?.thumb),
  });
  if (!start.ok || !start.data) throw new Error(start.ok ? "Couldn't start the upload" : start.error);
  const t = start.data;
  try {
    await putWithFallback(t.video, file, file.type, opts.onProgress, opts.signal);
    if (t.thumb && meta?.thumb) await putWithFallback(t.thumb, meta.thumb, "image/jpeg", undefined, opts.signal).catch(() => {});
    opts.onPhase?.("saving");
    const done = await finishUpload(t.versionId);
    if (!done.ok) throw new Error(done.error);
    return t;
  } catch (e) {
    await cancelUpload(t.versionId);
    throw e;
  }
}

export const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";
