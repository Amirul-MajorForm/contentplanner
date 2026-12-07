import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutBucketCorsCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Upload } from "@aws-sdk/lib-storage";

/**
 * Where uploaded edits live.
 * - "s3": a Railway Storage Bucket (or any S3-compatible store). Browsers upload and stream directly.
 * - "local": a folder on disk, for development only (LOCAL_STORAGE_DIR).
 * - "off": nothing configured; uploads are disabled rather than written to the container's temporary disk.
 */
export type StorageMode = "s3" | "local" | "off";
export function storageMode(): StorageMode {
  if (process.env.BUCKET && process.env.ACCESS_KEY_ID && process.env.SECRET_ACCESS_KEY) return "s3";
  if (process.env.LOCAL_STORAGE_DIR) return "local";
  return "off";
}

let s3: S3Client | null = null;
function client() {
  s3 ??= new S3Client({
    region: process.env.REGION || "auto",
    endpoint: process.env.ENDPOINT || undefined,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
    credentials: { accessKeyId: process.env.ACCESS_KEY_ID!, secretAccessKey: process.env.SECRET_ACCESS_KEY! },
  });
  return s3;
}
const bucket = () => process.env.BUCKET!;

const KEY_RE = /^[a-z0-9][a-z0-9/_.-]*$/i;
export function safeKey(key: string) {
  return KEY_RE.test(key) && !key.split("/").includes("..");
}

// --------------------------------------------------------------------------
// Signed tokens for the app's own upload and file routes (local mode and the
// proxy fallback). Keeps those routes from accepting arbitrary keys.
// --------------------------------------------------------------------------
function secret() {
  return process.env.AUTH_SECRET || process.env.SECRET_ACCESS_KEY || process.env.DATABASE_URL || "contentlab-dev";
}
export function signKey(key: string, purpose: "put" | "get", expiresAt: number) {
  const mac = createHmac("sha256", secret()).update(`${purpose}:${key}:${expiresAt}`).digest("base64url");
  return `${expiresAt}.${mac}`;
}
export function verifyKey(key: string, purpose: "put" | "get", token: string | null) {
  if (!token || !safeKey(key)) return false;
  const [exp, mac] = token.split(".");
  if (!exp || !mac || Number(exp) < Date.now()) return false;
  const want = signKey(key, purpose, Number(exp)).split(".")[1];
  const a = Buffer.from(mac);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}
const appRoute = (route: string, key: string, purpose: "put" | "get", ttlMs: number) =>
  `${route}?key=${encodeURIComponent(key)}&t=${signKey(key, purpose, Date.now() + ttlMs)}`;

// --------------------------------------------------------------------------
// URLs
// --------------------------------------------------------------------------

const UPLOAD_TTL = 2 * 60 * 60 * 1000;
const VIEW_TTL = 12 * 60 * 60 * 1000;

/** Where the browser should PUT the file. `proxy` is the fallback through the app. */
export async function uploadTarget(key: string, contentType: string) {
  const proxy = appRoute("/api/files/upload", key, "put", UPLOAD_TTL);
  if (storageMode() === "s3") {
    const direct = await getSignedUrl(client(), new PutObjectCommand({ Bucket: bucket(), Key: key, ContentType: contentType }), {
      expiresIn: UPLOAD_TTL / 1000,
    });
    return { direct, proxy };
  }
  return { direct: null, proxy };
}

/**
 * Same-origin URL through the app (works in both modes). Used where the browser must read
 * pixels, e.g. grabbing a frame for a thumbnail, which a cross-origin bucket URL would block.
 */
export function sameOriginUrl(key: string) {
  return appRoute("/api/files", key, "get", VIEW_TTL);
}

/** A URL the browser can stream from (supports range requests for scrubbing). */
export async function viewUrl(key: string) {
  if (storageMode() === "s3") {
    return getSignedUrl(client(), new GetObjectCommand({ Bucket: bucket(), Key: key }), { expiresIn: VIEW_TTL / 1000 });
  }
  return appRoute("/api/files", key, "get", VIEW_TTL);
}

// --------------------------------------------------------------------------
// Server-side operations
// --------------------------------------------------------------------------

function localPath(key: string) {
  const root = path.resolve(process.env.LOCAL_STORAGE_DIR!);
  const p = path.resolve(root, key);
  if (!p.startsWith(root + path.sep)) throw new Error("Bad key");
  return p;
}

/** Stream a request body into storage (local mode, and the proxy fallback for S3). */
export async function putStream(key: string, body: ReadableStream<Uint8Array>, contentType: string) {
  if (storageMode() === "s3") {
    await new Upload({
      client: client(),
      params: { Bucket: bucket(), Key: key, Body: Readable.fromWeb(body as never), ContentType: contentType },
      queueSize: 3,
      partSize: 10 * 1024 * 1024,
    }).done();
    return;
  }
  const file = localPath(key);
  await mkdir(path.dirname(file), { recursive: true });
  await pipeline(Readable.fromWeb(body as never), createWriteStream(file));
}

/** Size in bytes if the object exists, else null. */
export async function objectSize(key: string): Promise<number | null> {
  try {
    if (storageMode() === "s3") {
      const h = await client().send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
      return h.ContentLength ?? 0;
    }
    return (await stat(localPath(key))).size;
  } catch {
    return null;
  }
}

/** Delete everything under a prefix, e.g. an edit's folder. */
export async function deletePrefix(prefix: string) {
  if (!safeKey(prefix)) return;
  if (storageMode() === "s3") {
    const c = client();
    let token: string | undefined;
    do {
      const list = await c.send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: prefix, ContinuationToken: token }));
      const keys = (list.Contents ?? []).flatMap((o) => (o.Key ? [{ Key: o.Key }] : []));
      if (keys.length) await c.send(new DeleteObjectsCommand({ Bucket: bucket(), Delete: { Objects: keys } }));
      token = list.IsTruncated ? list.NextContinuationToken : undefined;
    } while (token);
    return;
  }
  if (storageMode() === "local") await rm(localPath(prefix), { recursive: true, force: true });
}

/** Read an object with an optional byte range, from the bucket or local disk. */
export async function readObject(key: string, range: string | null) {
  if (storageMode() !== "s3") return localFile(key, range);
  try {
    const r = await client().send(new GetObjectCommand({ Bucket: bucket(), Key: key, Range: range ?? undefined }));
    const total = Number(/\/(\d+)$/.exec(r.ContentRange ?? "")?.[1] ?? r.ContentLength ?? 0);
    const m = /bytes (\d+)-(\d+)/.exec(r.ContentRange ?? "");
    const start = m ? Number(m[1]) : 0;
    const end = m ? Number(m[2]) : total - 1;
    return { status: (r.ContentRange ? 206 : 200) as 200 | 206, size: total, start, end, stream: r.Body as Readable };
  } catch (e) {
    if ((e as { name?: string }).name === "InvalidRange") return { status: 416 as const, size: (await objectSize(key)) ?? 0 };
    throw e;
  }
}

/** Remove one object (ignores missing ones). */
export async function deleteObject(key: string) {
  if (!safeKey(key)) return;
  if (storageMode() === "s3") {
    await client().send(new DeleteObjectsCommand({ Bucket: bucket(), Delete: { Objects: [{ Key: key }] } })).catch(() => {});
    return;
  }
  if (storageMode() === "local") await rm(localPath(key), { force: true });
}

/** Local mode: read a file with optional byte range. */
export async function localFile(key: string, range: string | null) {
  const file = localPath(key);
  const { size } = await stat(file);
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range);
  if (m && (m[1] || m[2])) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start >= size || start > end) return { status: 416 as const, size };
    return { status: 206 as const, size, start, end, stream: createReadStream(file, { start, end }) };
  }
  return { status: 200 as const, size, start: 0, end: size - 1, stream: createReadStream(file) };
}

/**
 * Allow browsers on the app's own origin to PUT directly to the bucket.
 * Runs once per server process; if the bucket refuses, uploads fall back to the proxy route.
 */
let corsDone: Promise<boolean> | null = null;
export function ensureBucketCors(origin: string | null) {
  if (storageMode() !== "s3") return Promise.resolve(false);
  const origins = [...new Set([process.env.APP_URL, origin].filter((o): o is string => Boolean(o)).map((o) => o.replace(/\/$/, "")))];
  if (!origins.length) return Promise.resolve(false);
  corsDone ??= client()
    .send(
      new PutBucketCorsCommand({
        Bucket: bucket(),
        CORSConfiguration: {
          CORSRules: [
            { AllowedOrigins: origins, AllowedMethods: ["PUT", "GET", "HEAD"], AllowedHeaders: ["*"], ExposeHeaders: ["ETag"], MaxAgeSeconds: 3600 },
          ],
        },
      }),
    )
    .then(() => true)
    .catch((e) => {
      console.warn("Could not set bucket CORS; browser uploads will go through the app.", e?.name ?? e);
      return false;
    });
  return corsDone;
}
