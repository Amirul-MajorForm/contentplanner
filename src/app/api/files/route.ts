import { Readable } from "node:stream";
import { readObject, storageMode, verifyKey } from "@/lib/storage";

/**
 * Serves stored files through the app with range support: all playback in local mode, and
 * same-origin reads in bucket mode (e.g. grabbing a frame for a thumbnail).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const key = url.searchParams.get("key") ?? "";
  if (storageMode() === "off" || !verifyKey(key, "get", url.searchParams.get("t"))) {
    return new Response("Not found", { status: 404 });
  }
  try {
    const f = await readObject(key, req.headers.get("range"));
    if (f.status === 416) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${f.size}` } });
    const type = key.endsWith(".jpg") ? "image/jpeg" : key.endsWith(".webm") ? "video/webm" : key.endsWith(".mov") ? "video/quicktime" : "video/mp4";
    return new Response(Readable.toWeb(f.stream) as ReadableStream, {
      status: f.status,
      headers: {
        "Content-Type": type,
        "Content-Length": String(f.end - f.start + 1),
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=3600",
        ...(f.status === 206 ? { "Content-Range": `bytes ${f.start}-${f.end}/${f.size}` } : {}),
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
