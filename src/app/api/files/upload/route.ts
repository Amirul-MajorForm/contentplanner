import { putStream, storageMode, verifyKey } from "@/lib/storage";

/**
 * Upload through the app: used in local mode, and as the fallback when the
 * browser can't PUT straight to the bucket. The signed token comes from startUpload.
 */
export async function PUT(req: Request) {
  const url = new URL(req.url);
  const key = url.searchParams.get("key") ?? "";
  if (storageMode() === "off" || !verifyKey(key, "put", url.searchParams.get("t"))) {
    return new Response("Upload link expired. Try again.", { status: 403 });
  }
  if (!req.body) return new Response("Empty upload", { status: 400 });
  try {
    await putStream(key, req.body, req.headers.get("content-type") || "application/octet-stream");
    return new Response(null, { status: 204 });
  } catch (e) {
    console.error("Upload failed", e);
    return new Response("Upload failed", { status: 500 });
  }
}
