"use client";

/** Turns rendered slides into files. Loaded on demand so the studio stays light. */

async function ready(node: HTMLElement) {
  await Promise.all(
    Array.from(node.querySelectorAll("img")).map((img) => (img.complete && img.naturalWidth ? Promise.resolve() : img.decode().catch(() => {}))),
  );
  if (document.fonts?.ready) await document.fonts.ready;
}

/**
 * The page's Google Fonts (Latin only) with the font files inlined, so exported slides use the
 * same type. Built once; falls back to system fonts if the fonts can't be fetched.
 */
let fontCss: Promise<string> | null = null;
function embeddedFonts() {
  fontCss ??= (async () => {
    try {
      const href = document.querySelector<HTMLLinkElement>('link[href*="fonts.googleapis.com/css"]')?.href;
      if (!href) return "";
      const css = await (await fetch(href)).text();
      const blocks = css.split("/* ").filter((b) => b.startsWith("latin */")).map((b) => b.slice(b.indexOf("*/") + 2));
      const out = await Promise.all(
        blocks.map(async (b) => {
          const m = b.match(/url\((https:[^)]+)\)/);
          if (!m) return "";
          return b.replace(m[0], `url(${await toDataUrl(await (await fetch(m[1])).blob())})`);
        }),
      );
      return out.join("\n");
    } catch {
      return "";
    }
  })();
  return fontCss;
}

export async function slideToBlob(node: HTMLElement, w: number, h: number): Promise<Blob> {
  const { toBlob } = await import("html-to-image");
  const [, css] = await Promise.all([ready(node), embeddedFonts()]);
  const blob = await toBlob(node, {
    width: w,
    height: h,
    pixelRatio: 1,
    cacheBust: false,
    style: { transform: "none" },
    ...(css ? { fontEmbedCSS: css } : { skipFonts: true }),
  });
  if (!blob) throw new Error("Couldn't draw that slide");
  return blob;
}

export function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const slug = (t: string) =>
  t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "carousel";

export async function zipSlides(blobs: Blob[], base: string) {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  blobs.forEach((b, i) => zip.file(`${base}-${String(i + 1).padStart(2, "0")}.png`, b));
  return zip.generateAsync({ type: "blob" });
}

const toDataUrl = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

/** PNG slide to a JPEG data URL, so a 10-page PDF stays a few MB. */
async function toJpeg(b: Blob) {
  const bmp = await createImageBitmap(b);
  const c = document.createElement("canvas");
  c.width = bmp.width;
  c.height = bmp.height;
  c.getContext("2d")!.drawImage(bmp, 0, 0);
  bmp.close();
  return c.toDataURL("image/jpeg", 0.9);
}

/** One page per slide, for LinkedIn document posts. */
export async function pdfSlides(blobs: Blob[], w: number, h: number) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "px", format: [w, h], orientation: h >= w ? "portrait" : "landscape", hotfixes: ["px_scaling"] });
  for (let i = 0; i < blobs.length; i++) {
    if (i) doc.addPage([w, h], h >= w ? "portrait" : "landscape");
    doc.addImage(await toJpeg(blobs[i]), "JPEG", 0, 0, w, h);
  }
  return doc.output("blob");
}

/** Shrink a photo to at most `max` px on the long side, as JPEG. */
export async function resizePhoto(file: File, max = 1800): Promise<{ blob: Blob; width: number; height: number }> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const width = Math.round(bmp.width * k);
  const height = Math.round(bmp.height * k);
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  c.getContext("2d")!.drawImage(bmp, 0, 0, width, height);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.88));
  if (!blob) throw new Error("Couldn't read that photo");
  return { blob, width, height };
}

/** PUT straight to storage, falling back through the app. */
export async function putPhoto(t: { direct: string | null; proxy: string }, blob: Blob) {
  const put = (url: string) => fetch(url, { method: "PUT", body: blob, headers: { "Content-Type": "image/jpeg" } });
  if (t.direct) {
    try {
      const r = await put(t.direct);
      if (r.ok) return;
    } catch {}
  }
  const r = await put(t.proxy);
  if (!r.ok) throw new Error("Upload failed");
}
