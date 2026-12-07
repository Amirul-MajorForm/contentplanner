"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  buildSlides,
  deletePhoto,
  finishPhotoUpload,
  generatePointers,
  rewriteSlide,
  saveCarousel,
  startPhotoUpload,
  undoRegenerate,
} from "@/app/carousel-actions";
import { ASPECTS, FONTS, SLIDE_FORMATS, aspectOf, newSlideId, type Pointers, type Slide, type SlideFormat, type SlideStyle } from "@/lib/carousel";
import { Icon } from "../Icon";
import { useShell } from "../Shell";
import { useToast } from "../Toast";
import { Thinking, useRun } from "../strategy/common";
import { SlideThumb, SlideView, stepNumbers, type PhotoRef } from "./SlideView";
import { pdfSlides, putPhoto, resizePhoto, save, slideToBlob, slug, zipSlides } from "./exporter";

export type StudioCarousel = {
  id: string;
  title: string;
  topic: string;
  ideaId: string | null;
  format: SlideFormat;
  slideCount: number;
  aspect: string;
  accent: string;
  pointers: Pointers | null;
  slides: Slide[];
  caption: string;
  hasPrevious: boolean;
  updatedAt: string;
};

type Meta = Pick<StudioCarousel, "title" | "topic" | "ideaId" | "format" | "slideCount" | "aspect" | "accent">;
type Patch = Partial<Meta & { slides: Slide[]; caption: string; pointers: Pointers }>;
type Panel = "pointers" | "slide" | "caption" | "brief" | "photos";

const SWATCHES = ["#e11d48", "#f97316", "#eab308", "#16a34a", "#0ea5e9", "#6366f1", "#18181b"];
const TITLE_LABEL: Partial<Record<SlideFormat, string>> = {
  text: "Contact name",
  quote: "Who said it",
  stat: "The number",
  myth: "The myth",
  poll: "Question",
  search: "What people type",
  comment: "Username",
  alerts: "Sender",
  email: "Subject",
  receipt: "Shop name",
  print: "Title (optional)",
};
const BODY_LABEL: Partial<Record<SlideFormat, string>> = {
  text: "Messages, one per line (> for replies)",
  stat: "What it means",
  myth: "The fact",
  comment: "The comment",
  alerts: "Notifications, one per line",
  sticky: "Note",
  print: "Handwritten caption",
  receipt: "Total line",
  captions: "Captions, one per line",
};
const ITEM_LABEL: Partial<Record<SlideFormat, string>> = {
  notes: "Ticked items, one per line",
  checklist: "Ticked items, one per line",
  poll: "Options, one per line",
  search: "Suggestions, one per line",
  receipt: "Lines, as 'thing - value'",
  editorial: "Kicker (first line)",
};
const WEIGHTS = [300, 400, 500, 600, 700, 800, 900];

function Slider({ label, value, min, max, step, onChange, fmt }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; fmt: (v: number) => string }) {
  return (
    <label className="cs-slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <output>{fmt(value)}</output>
    </label>
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

function TextStyleRow({ label, size, weight, italic, onSize, onWeight, onItalic }: { label: string; size: number; weight?: number; italic: boolean; onSize: (v: number) => void; onWeight: (v?: number) => void; onItalic: (v: boolean) => void }) {
  return (
    <div className="cs-style-row">
      <Slider label={`${label} size`} value={size} min={0.5} max={1.8} step={0.05} onChange={onSize} fmt={pct} />
      <div className="cs-style-pair">
        <select className="input" aria-label={`${label} weight`} value={weight ?? ""} onChange={(e) => onWeight(e.target.value ? Number(e.target.value) : undefined)}>
          <option value="">Weight: default</option>
          {WEIGHTS.map((w) => <option key={w} value={w}>Weight {w}{w === 700 ? " (bold)" : w === 400 ? " (regular)" : ""}</option>)}
        </select>
        <button type="button" className="cs-toggle" aria-pressed={weight != null && weight >= 700} onClick={() => onWeight(weight != null && weight >= 700 ? undefined : 800)} title={`Bold ${label.toLowerCase()}`}><b>B</b></button>
        <button type="button" className="cs-toggle" aria-pressed={italic} onClick={() => onItalic(!italic)} title={`Italic ${label.toLowerCase()}`}><i>I</i></button>
      </div>
    </div>
  );
}

function StyleControls({ style, hasPhoto, onChange, onAll }: { style: SlideStyle; hasPhoto: boolean; onChange: (p: Partial<SlideStyle>) => void; onAll: () => void }) {
  const dirty = Object.keys(style).length > 0;
  return (
    <details className="cs-style" open>
      <summary>Style and sizing</summary>
      <div className="field">
        <span className="label" id="cs-font">Font</span>
        <div className="seg cs-seg-tight" role="radiogroup" aria-labelledby="cs-font">
          <button type="button" role="radio" aria-checked={!style.font} onClick={() => onChange({ font: undefined })}>Default</button>
          {FONTS.map((f) => (
            <button key={f.id} type="button" role="radio" aria-checked={style.font === f.id} className={`cs-font-${f.id}`} onClick={() => onChange({ font: f.id })}>{f.name}</button>
          ))}
        </div>
      </div>
      <TextStyleRow
        label="Title"
        size={style.titleSize ?? 1}
        weight={style.titleWeight}
        italic={!!style.titleItalic}
        onSize={(v) => onChange({ titleSize: v === 1 ? undefined : v })}
        onWeight={(v) => onChange({ titleWeight: v })}
        onItalic={(v) => onChange({ titleItalic: v || undefined })}
      />
      <TextStyleRow
        label="Text"
        size={style.bodySize ?? 1}
        weight={style.bodyWeight}
        italic={!!style.bodyItalic}
        onSize={(v) => onChange({ bodySize: v === 1 ? undefined : v })}
        onWeight={(v) => onChange({ bodyWeight: v })}
        onItalic={(v) => onChange({ bodyItalic: v || undefined })}
      />
      <Slider label="Box width" value={style.boxWidth ?? 1} min={0.5} max={1} step={0.05} onChange={(v) => onChange({ boxWidth: v === 1 ? undefined : v })} fmt={pct} />
      <div className="cs-style-pair">
        <div className="seg cs-seg-tight" role="radiogroup" aria-label="Position">
          {(["top", "middle", "bottom"] as const).map((p) => (
            <button key={p} type="button" role="radio" aria-checked={style.position === p} onClick={() => onChange({ position: style.position === p ? undefined : p })}>{p[0].toUpperCase() + p.slice(1)}</button>
          ))}
        </div>
        <div className="seg cs-seg-tight" role="radiogroup" aria-label="Alignment">
          {(["left", "center"] as const).map((a) => (
            <button key={a} type="button" role="radio" aria-checked={style.align === a} onClick={() => onChange({ align: style.align === a ? undefined : a })}>{a === "left" ? "Left" : "Centre"}</button>
          ))}
        </div>
      </div>
      {hasPhoto && (
        <>
          <Slider label="Photo zoom" value={style.photoZoom ?? 1} min={1} max={3} step={0.05} onChange={(v) => onChange({ photoZoom: v === 1 ? undefined : v })} fmt={pct} />
          <Slider label="Photo left/right" value={style.photoX ?? 50} min={0} max={100} step={1} onChange={(v) => onChange({ photoX: v === 50 ? undefined : v })} fmt={(v) => `${v}%`} />
          <Slider label="Photo up/down" value={style.photoY ?? 50} min={0} max={100} step={1} onChange={(v) => onChange({ photoY: v === 50 ? undefined : v })} fmt={(v) => `${v}%`} />
        </>
      )}
      <div className="cs-style-pair">
        <button type="button" className="btn" onClick={onAll}>Apply to all slides</button>
        <button type="button" className="btn" disabled={!dirty} onClick={() => onChange(Object.fromEntries(Object.keys(style).map((k) => [k, undefined])) as Partial<SlideStyle>)}>Reset</button>
      </div>
    </details>
  );
}

const blankSlide = (format: SlideFormat): Slide => ({ id: newSlideId(), format, title: "", body: "", items: [], photoId: null });

export function Studio({
  clientId,
  carousel,
  photos: initialPhotos,
  ideas,
  handle,
  aiOn,
}: {
  clientId: string;
  carousel: StudioCarousel;
  photos: PhotoRef[];
  ideas: { id: string; title: string }[];
  handle: { name: string; at: string };
  aiOn: boolean;
}) {
  const toast = useToast();
  const { openDrawer } = useShell();
  const [meta, setMeta] = useState<Meta>(carousel);
  const [slides, setSlides] = useState<Slide[]>(carousel.slides);
  const [caption, setCaption] = useState(carousel.caption);
  const [pointers, setPointers] = useState<Pointers | null>(carousel.pointers);
  const [photos, setPhotos] = useState<PhotoRef[]>(initialPhotos);
  const [cur, setCur] = useState(0);
  const [panel, setPanel] = useState<Panel>(carousel.slides.length ? "slide" : "pointers");

  // Take the server's copy after Claude changes something.
  useEffect(() => {
    setMeta(carousel);
    setSlides(carousel.slides);
    setCaption(carousel.caption);
    setPointers(carousel.pointers);
    setCur((c) => Math.min(c, Math.max(0, carousel.slides.length - 1)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carousel.updatedAt]);
  useEffect(() => setPhotos(initialPhotos), [initialPhotos]);

  // ---- autosave -----------------------------------------------------------
  const pending = useRef<Patch>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [saveState, setSaveState] = useState<"saved" | "dirty" | "saving" | "error">("saved");
  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const patch = pending.current;
    if (!Object.keys(patch).length) return true;
    pending.current = {};
    setSaveState("saving");
    const r = await saveCarousel(carousel.id, patch);
    if (!r.ok) {
      setSaveState("error");
      toast(r.error, "error");
      return false;
    }
    setSaveState(Object.keys(pending.current).length ? "dirty" : "saved");
    return true;
  }, [carousel.id, toast]);
  const queue = (patch: Patch) => {
    pending.current = { ...pending.current, ...patch };
    setSaveState("dirty");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, 700);
  };
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (Object.keys(pending.current).length) e.preventDefault();
    };
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("beforeunload", onLeave);
      void flush();
    };
  }, [flush]);

  const setM = <K extends keyof Meta>(k: K, v: Meta[K]) => {
    setMeta((m) => ({ ...m, [k]: v }));
    queue({ [k]: v } as Patch);
  };
  const setS = (next: Slide[]) => {
    setSlides(next);
    queue({ slides: next });
  };
  const patchSlide = (p: Partial<Slide>) => setS(slides.map((s, i) => (i === cur ? { ...s, ...p } : s)));
  const setP = (next: Pointers) => {
    setPointers(next);
    queue({ pointers: next });
  };

  // ---- Claude --------------------------------------------------------------
  const ai = useRun();
  const [busy, setBusy] = useState<string | null>(null);
  const [buildNotes, setBuildNotes] = useState("");
  const [regenOpen, setRegenOpen] = useState(false);
  const [rewriteNotes, setRewriteNotes] = useState("");
  const claude = (label: string, fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void, ok?: string) => {
    setBusy(label);
    ai.run(
      async () => {
        if (!(await flush())) return { ok: false as const, error: "Couldn't save your changes first" };
        const r = await fn();
        setBusy(null);
        return r.ok ? { ok: true as const } : { ok: false as const, error: r.error ?? "Something went wrong" };
      },
      after,
      ok,
    );
  };
  useEffect(() => {
    if (!ai.pending) setBusy(null);
  }, [ai.pending]);

  // ---- photos ----------------------------------------------------------------
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  /** Upload images; the first one goes onto slide `assignTo` when given. */
  const upload = async (files: FileList | File[] | null, assignTo?: number) => {
    const list = Array.from(files ?? []).filter((f) => f.type.startsWith("image/"));
    if (!list.length) return;
    setUploading((n) => n + list.length);
    let first = true;
    for (const f of list) {
      try {
        const img = await resizePhoto(f);
        const start = await startPhotoUpload(carousel.id, { width: img.width, height: img.height });
        if (!start.ok) throw new Error(start.error);
        await putPhoto(start.data!.target, img.blob);
        const done = await finishPhotoUpload(start.data!.photoId);
        if (!done.ok) throw new Error(done.error);
        const photo = { id: done.data!.id, url: done.data!.url };
        setPhotos((p) => [...p, photo]);
        if (first && assignTo != null) {
          setSlides((cur) => {
            const next = cur.map((x, i) => (i === assignTo ? { ...x, photoId: photo.id } : x));
            queue({ slides: next });
            return next;
          });
        }
        first = false;
      } catch (e) {
        toast(e instanceof Error ? e.message : "Upload failed", "error");
      } finally {
        setUploading((n) => n - 1);
      }
    }
  };
  /** Drop a photo from the bank, or an image file from the computer, onto a slide. */
  const dropOn = (e: React.DragEvent, index: number) => {
    const id = e.dataTransfer.getData("text/x-photo");
    if (id) {
      e.preventDefault();
      setS(slides.map((x, i) => (i === index ? { ...x, photoId: id } : x)));
      return;
    }
    if (e.dataTransfer.files.length) {
      e.preventDefault();
      void upload(e.dataTransfer.files, slides[index] ? index : undefined);
    }
  };
  const canDrop = (e: React.DragEvent) => {
    if (e.dataTransfer.types.includes("text/x-photo") || e.dataTransfer.types.includes("Files")) e.preventDefault();
  };
  // Paste an image (e.g. a screenshot) onto the current slide; Cmd/Ctrl+S saves now.
  const curRef = useRef(0);
  curRef.current = cur;
  const uploadRef = useRef(upload);
  uploadRef.current = upload;
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (!files.length) return;
      e.preventDefault();
      void uploadRef.current(files, curRef.current);
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void flush().then((ok) => ok && toast("Saved"));
      }
    };
    document.addEventListener("paste", onPaste);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("paste", onPaste);
      document.removeEventListener("keydown", onKey);
    };
  }, [flush, toast]);

  const removePhoto = async (id: string) => {
    setPhotos((p) => p.filter((x) => x.id !== id));
    setSlides((s) => s.map((x) => (x.photoId === id ? { ...x, photoId: null } : x)));
    const r = await deletePhoto(id);
    if (!r.ok) toast(r.error, "error");
  };
  const photoOf = (s: Slide | undefined) => (s?.photoId ? photos.find((p) => p.id === s.photoId) ?? null : null);
  const assign = (photoId: string | null) => {
    if (!slides[cur]) return;
    patchSlide({ photoId: slides[cur].photoId === photoId ? null : photoId });
  };
  const fillPhotos = () => {
    if (!photos.length) return;
    setS(slides.map((s, i) => ({ ...s, photoId: photos[i % photos.length].id })));
  };

  // ---- slide ops -------------------------------------------------------------
  const addSlide = () => {
    if (slides.length >= 20) return toast("Carousels top out at 20 slides", "error");
    const next = [...slides.slice(0, cur + 1), blankSlide(meta.format), ...slides.slice(cur + 1)];
    setS(next);
    setCur(slides.length ? cur + 1 : 0);
    setPanel("slide");
  };
  const move = (d: -1 | 1) => {
    const j = cur + d;
    if (j < 0 || j >= slides.length) return;
    const next = [...slides];
    [next[cur], next[j]] = [next[j], next[cur]];
    setS(next);
    setCur(j);
  };
  const removeSlide = () => {
    if (!slides[cur]) return;
    setS(slides.filter((_, i) => i !== cur));
    setCur(Math.max(0, cur - 1));
  };
  const dupSlide = () => {
    if (!slides[cur] || slides.length >= 20) return;
    const next = [...slides];
    next.splice(cur + 1, 0, { ...slides[cur], id: newSlideId() });
    setS(next);
    setCur(cur + 1);
  };

  // ---- preview size -----------------------------------------------------------
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageW, setStageW] = useState(420);
  const a = aspectOf(meta.aspect);
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const w = e.contentRect.width;
      const maxH = Math.max(380, window.innerHeight - 290);
      setStageW(Math.floor(Math.min(w, 520, (maxH * a.w) / a.h)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [a.w, a.h]);

  // ---- export ------------------------------------------------------------------
  const exportRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState<null | "one" | "zip" | "pdf">(null);
  const doExport = async (kind: "one" | "zip" | "pdf") => {
    if (!slides.length) return;
    setExporting(kind);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    try {
      const nodes = Array.from(exportRef.current?.querySelectorAll<HTMLElement>(".sl") ?? []);
      const base = slug(meta.title);
      if (kind === "one") {
        save(await slideToBlob(nodes[cur], a.w, a.h), `${base}-${String(cur + 1).padStart(2, "0")}.png`);
      } else {
        const blobs: Blob[] = [];
        for (const n of nodes) blobs.push(await slideToBlob(n, a.w, a.h));
        if (kind === "zip") save(await zipSlides(blobs, base), `${base}.zip`);
        else save(await pdfSlides(blobs, a.w, a.h), `${base}.pdf`);
      }
    } catch (e) {
      console.error(e);
      toast("Couldn't export. Try again.", "error");
    } finally {
      setExporting(null);
    }
  };

  const slide = slides[cur];
  const picked = pointers ? pointers.hooks.filter((p) => p.picked).length + pointers.points.filter((p) => p.picked).length : 0;
  const canAi = aiOn && !ai.pending && Boolean(meta.topic.trim() || meta.ideaId);
  const view = { aspect: meta.aspect, accent: meta.accent, handle, total: slides.length };
  const steps = stepNumbers(slides);
  const setStyle = (p: Partial<SlideStyle>) => {
    if (!slide) return;
    const next: SlideStyle = { ...(slide.style ?? {}), ...p };
    for (const k of Object.keys(next) as (keyof SlideStyle)[]) if (next[k] === undefined) delete next[k];
    patchSlide({ style: Object.keys(next).length ? next : undefined });
  };

  // Wrap the selection in the last text field used with a mark (**bold**, _italic_, *highlight*, ~strike~).
  const fieldRef = useRef<{ el: HTMLInputElement | HTMLTextAreaElement; key: "title" | "body" | "items" } | null>(null);
  const track = (key: "title" | "body" | "items") => (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    fieldRef.current = { el: e.currentTarget, key };
  };
  const wrap = (mark: string) => {
    const f = fieldRef.current;
    if (!f || !slide) return toast("Click into the title or text first", "error");
    const { el, key } = f;
    const v = el.value;
    let a = el.selectionStart ?? 0;
    let b = el.selectionEnd ?? 0;
    if (a === b) {
      // No selection: use the word under the cursor.
      while (a > 0 && /\S/.test(v[a - 1])) a--;
      while (b < v.length && /\S/.test(v[b])) b++;
    }
    if (a === b) return;
    const next = v.slice(0, a) + mark + v.slice(a, b) + mark + v.slice(b);
    patchSlide(key === "items" ? { items: next.split("\n").slice(0, 12) } : { [key]: next });
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + mark.length, b + mark.length);
    });
  };

  // ---- panels --------------------------------------------------------------
  const brief = (
    <section className="card cs-panel" aria-labelledby="cs-brief">
      <h3 id="cs-brief">Brief</h3>
      <div className="field">
        <label className="label" htmlFor="cs-title">Name</label>
        <input id="cs-title" className="input" value={meta.title} onChange={(e) => setM("title", e.target.value)} />
      </div>
      <div className="field">
        <label className="label" htmlFor="cs-topic">Topic</label>
        <textarea id="cs-topic" className="textarea" rows={3} value={meta.topic} onChange={(e) => setM("topic", e.target.value)} placeholder="What is this carousel about? This becomes the cover." />
      </div>
      <div className="field">
        <label className="label" htmlFor="cs-idea">Linked idea</label>
        <select id="cs-idea" className="input" value={meta.ideaId ?? ""} onChange={(e) => setM("ideaId", e.target.value || null)}>
          <option value="">None</option>
          {ideas.map((i) => <option key={i.id} value={i.id}>{i.title}</option>)}
        </select>
      </div>
      <div className="field">
        <span className="label" id="cs-fmt">Format</span>
        <div className="cs-formats" role="radiogroup" aria-labelledby="cs-fmt">
          {SLIDE_FORMATS.map((f) => (
            <button key={f.id} type="button" role="radio" aria-checked={meta.format === f.id} title={f.hint} onClick={() => setM("format", f.id)}>
              {f.name}
            </button>
          ))}
        </div>
      </div>
      <div className="cs-row">
        <div className="field">
          <span className="label" id="cs-count">Slides</span>
          <div className="cs-stepper" role="group" aria-labelledby="cs-count">
            <button type="button" aria-label="Fewer slides" onClick={() => setM("slideCount", Math.max(3, meta.slideCount - 1))}>−</button>
            <span>{meta.slideCount}</span>
            <button type="button" aria-label="More slides" onClick={() => setM("slideCount", Math.min(10, meta.slideCount + 1))}>+</button>
          </div>
        </div>
        <div className="field">
          <span className="label" id="cs-size">Size</span>
          <div className="seg cs-size" role="radiogroup" aria-labelledby="cs-size">
            {ASPECTS.map((x) => (
              <button key={x.id} type="button" role="radio" aria-checked={meta.aspect === x.id} title={x.label} onClick={() => setM("aspect", x.id)}>{x.id}</button>
            ))}
          </div>
        </div>
      </div>
      <div className="field">
        <span className="label" id="cs-accent">Accent</span>
        <div className="cs-swatches" role="radiogroup" aria-labelledby="cs-accent">
          {SWATCHES.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={meta.accent.toLowerCase() === c} aria-label={c} style={{ background: c }} onClick={() => setM("accent", c)} />
          ))}
          <label className="cs-swatch-custom" title="Custom colour">
            <input type="color" value={meta.accent} onChange={(e) => setM("accent", e.target.value)} aria-label="Custom accent colour" />
          </label>
        </div>
      </div>
    </section>
  );

  const photoPanel = (
    <section className="card cs-panel" aria-labelledby="cs-photos">
      <div className="cs-panel-head">
        <h3 id="cs-photos">Photos</h3>
        {photos.length > 0 && slides.length > 0 && <button type="button" className="link-btn" onClick={fillPhotos}>Fill slides in order</button>}
      </div>
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { void upload(e.target.files); e.target.value = ""; }} />
      <button
        type="button"
        className="cs-drop"
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); void upload(e.dataTransfer.files); }}
      >
        <Icon name="image" size={18} />
        {uploading ? `Uploading ${uploading}…` : "Drop photos or click to add"}
      </button>
      {photos.length > 0 && (
        <div className="cs-photos">
          {photos.map((p) => (
            <div key={p.id} className={`cs-photo${slide?.photoId === p.id ? " on" : ""}`}>
              <button
                type="button"
                draggable
                onDragStart={(e) => e.dataTransfer.setData("text/x-photo", p.id)}
                onClick={() => assign(p.id)}
                aria-label={slide?.photoId === p.id ? "Remove from this slide" : `Use on slide ${cur + 1}`}
                disabled={!slide}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" loading="lazy" />
              </button>
              <button type="button" className="cs-photo-x" aria-label="Delete photo" onClick={() => removePhoto(p.id)}><Icon name="x" size={12} /></button>
            </div>
          ))}
        </div>
      )}
      <p className="note">Click a photo to put it on the current slide, or drag it onto the preview.</p>
    </section>
  );

  const pointersPanel = (
    <div className="cs-pane">
      <p className="note">Claude researches hooks and talking points from the brief and the client&apos;s strategy. Tick the ones you want, then build.</p>
      {busy === "pointers" ? (
        <Thinking label="Researching pointers" />
      ) : (
        <button type="button" className="btn" disabled={!canAi} onClick={() => claude("pointers", () => generatePointers(carousel.id))}>
          <Icon name="search" size={15} /> {pointers ? "More pointers" : "Research pointers"}
        </button>
      )}
      {pointers && (["hooks", "points"] as const).map((k) => (
        <fieldset key={k} className="cs-pointers">
          <legend>{k === "hooks" ? "Cover hooks" : "Talking points"}</legend>
          {pointers[k].map((p, i) => (
            <label key={i} className={p.picked ? "on" : ""}>
              <input
                type="checkbox"
                checked={p.picked}
                onChange={() => setP({ ...pointers, [k]: pointers[k].map((x, j) => (j === i ? { ...x, picked: !x.picked } : x)) })}
              />
              <span>{p.text}</span>
            </label>
          ))}
        </fieldset>
      ))}
      <div className="cs-build">
        <input className="input" value={buildNotes} onChange={(e) => setBuildNotes(e.target.value)} placeholder="Optional direction, e.g. end on a question" aria-label="Direction for the build" />
        {busy === "build" ? (
          <Thinking label={`Writing ${meta.slideCount} slides`} />
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            disabled={!canAi}
            onClick={() => claude("build", () => buildSlides(carousel.id, buildNotes), () => { setBuildNotes(""); setCur(0); setPanel("slide"); }, "Slides ready")}
          >
            {slides.length ? `Rebuild ${meta.slideCount} slides` : `Build ${meta.slideCount} slides`}{picked ? ` from ${picked} picked` : ""}
          </button>
        )}
        {!meta.topic.trim() && !meta.ideaId && <p className="note">Add a topic or link an idea first.</p>}
        {slides.length > 0 && <p className="note">Rebuilding replaces the text on every slide. Photos stay where they are.</p>}
      </div>
    </div>
  );

  const slidePanel = slide ? (
    <div className="cs-pane">
      <div className="cs-panel-head">
        <strong>Slide {cur + 1}</strong>
        <span className="note">{cur === 0 ? "Cover" : cur === slides.length - 1 ? "Last slide" : ""}</span>
      </div>
      <div className="cs-formats small" role="radiogroup" aria-label="Slide format">
        {SLIDE_FORMATS.map((f) => (
          <button key={f.id} type="button" role="radio" aria-checked={slide.format === f.id} title={f.hint} onClick={() => patchSlide({ format: f.id })}>{f.name}</button>
        ))}
      </div>
      <div className="cs-marks" role="toolbar" aria-label="Text formatting">
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => wrap("**")} title="Bold the selected words"><b>B</b></button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => wrap("_")} title="Italicise the selected words"><i>I</i></button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => wrap("*")} title="Highlight the selected words"><span className="cs-mark-hi">H</span></button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => wrap("~")} title="Cross out the selected words"><s>S</s></button>
        <span className="note">Select words, then pick a style</span>
      </div>
      <div className="field">
        <label className="label" htmlFor="cs-s-title">{TITLE_LABEL[slide.format] ?? "Title"}</label>
        <input id="cs-s-title" className="input" value={slide.title} onFocus={track("title")} onChange={(e) => patchSlide({ title: e.target.value })} />
      </div>
      <div className="field">
        <label className="label" htmlFor="cs-s-body">{BODY_LABEL[slide.format] ?? "Text"}</label>
        <textarea id="cs-s-body" className="textarea" rows={4} value={slide.body} onFocus={track("body")} onChange={(e) => patchSlide({ body: e.target.value })} />
      </div>
      {["notes", "checklist", "poll", "search", "receipt", "editorial"].includes(slide.format) && (
        <div className="field">
          <label className="label" htmlFor="cs-s-items">{ITEM_LABEL[slide.format] ?? "Items, one per line"}</label>
          <textarea id="cs-s-items" className="textarea" rows={3} value={slide.items.join("\n")} onFocus={track("items")} onChange={(e) => patchSlide({ items: e.target.value.split("\n").slice(0, 12) })} />
        </div>
      )}
      <StyleControls style={slide.style ?? {}} hasPhoto={!!slide.photoId} onChange={setStyle} onAll={() => { setS(slides.map((x) => ({ ...x, style: slide.style }))); toast("Style applied to every slide"); }} />
      {aiOn && (
        <form
          className="cs-rewrite"
          onSubmit={(e) => {
            e.preventDefault();
            claude("rewrite", () => rewriteSlide(carousel.id, slide.id, rewriteNotes), () => setRewriteNotes(""), "Slide rewritten");
          }}
        >
          <input className="input" value={rewriteNotes} onChange={(e) => setRewriteNotes(e.target.value)} placeholder="What should change? e.g. punchier, fewer words" aria-label="What should change on this slide" />
          {busy === "rewrite" ? <Thinking label="Rewriting" /> : <button type="submit" className="btn" disabled={ai.pending}>Rewrite slide</button>}
        </form>
      )}
    </div>
  ) : (
    <div className="cs-pane"><p className="note">No slides yet. Build them from the brief, or add a blank slide.</p></div>
  );

  const captionPanel = (
    <div className="cs-pane">
      <label className="label" htmlFor="cs-caption">Caption</label>
      <textarea id="cs-caption" className="textarea" rows={10} value={caption} onChange={(e) => { setCaption(e.target.value); queue({ caption: e.target.value }); }} placeholder="Claude writes one when it builds the slides." />
      <button
        type="button"
        className="btn"
        disabled={!caption.trim()}
        onClick={() => navigator.clipboard.writeText(caption).then(() => toast("Caption copied"), () => toast("Couldn't copy", "error"))}
      >
        Copy caption
      </button>
    </div>
  );

  const tabs: [Panel, string][] = [["pointers", "Pointers"], ["slide", "Edit slide"], ["caption", "Caption"]];
  const mobileTabs: [Panel, string][] = [["brief", "Brief"], ["pointers", "Pointers"], ["slide", "Slide"], ["photos", "Photos"], ["caption", "Caption"]];

  return (
    <>
      <header className="header cs-header">
        <div className="header-row">
          <button type="button" className="icon-btn alt only-mobile" onClick={openDrawer} aria-label="Open menu"><Icon name="menu" size={20} /></button>
          <Link href={`/c/${clientId}/carousels`} className="icon-btn alt" aria-label="All carousels"><Icon name="back" size={18} /></Link>
          <div className="header-title">
            <h1>{meta.title || "Untitled carousel"}</h1>
            <div className="sub">
              Carousel studio · <span className={`cs-save ${saveState}`} aria-live="polite">{saveState === "saved" ? "All changes saved" : saveState === "saving" ? "Saving…" : saveState === "error" ? "Not saved" : "Unsaved changes"}</span>
            </div>
          </div>
          <div className="cs-head-actions">
            {carousel.hasPrevious && slides.length > 0 && (
              <button type="button" className="btn" disabled={ai.pending} onClick={() => claude("undo", () => undoRegenerate(carousel.id), undefined, "Previous version restored")}>
                Undo regenerate
              </button>
            )}
            {aiOn && (
              <div className="cs-regen">
                <button type="button" className="btn" aria-expanded={regenOpen} disabled={ai.pending || !canAi} onClick={() => setRegenOpen((o) => !o)}>
                  {busy === "build" ? "Regenerating…" : "Regenerate"}
                </button>
                {regenOpen && (
                  <form
                    className="card cs-regen-pop"
                    onSubmit={(e) => {
                      e.preventDefault();
                      setRegenOpen(false);
                      claude("build", () => buildSlides(carousel.id, buildNotes), () => { setBuildNotes(""); setCur(0); setPanel("slide"); }, "Carousel regenerated");
                    }}
                  >
                    <label className="label" htmlFor="cs-regen-notes">What should change?</label>
                    <input id="cs-regen-notes" className="input" autoFocus value={buildNotes} onChange={(e) => setBuildNotes(e.target.value)} placeholder="Optional, e.g. more playful, fewer words" />
                    <p className="note">Rewrites every slide and the caption with your ticked pointers. Photos and styling stay. You can undo it.</p>
                    <div className="cs-regen-row">
                      <button type="button" className="btn" onClick={() => setRegenOpen(false)}>Cancel</button>
                      <button type="submit" className="btn btn-primary">Regenerate {meta.slideCount} slides</button>
                    </div>
                  </form>
                )}
              </div>
            )}
            <button
              type="button"
              className={`btn ${saveState === "saved" ? "" : "btn-primary"}`}
              disabled={saveState === "saving"}
              onClick={() => void flush().then((ok) => ok && toast("Saved"))}
              title="Save now (Ctrl or Cmd + S)"
            >
              {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : "Save"}
            </button>
          </div>
        </div>
      </header>

      <div className="content cs">
        <div className="cs-left">
          {brief}
          {photoPanel}
        </div>

        <div className="cs-center">
          <div
            className="cs-stage"
            ref={stageRef}
            onDragOver={canDrop}
            onDrop={(e) => dropOn(e, cur)}
          >
            {slide ? (
              <SlideThumb {...view} slide={slide} photo={photoOf(slide)} index={cur} stepNo={steps[cur]} width={stageW} />
            ) : (
              <div className="cs-empty" style={{ width: stageW, height: (stageW * a.h) / a.w }}>
                <Icon name="image" size={26} />
                <p>Write the brief, then research pointers or build the slides.</p>
                <button type="button" className="btn" onClick={addSlide}><Icon name="plus" size={14} /> Blank slide</button>
              </div>
            )}
          </div>

          {slides.length > 0 && (
            <>
              <div className="cs-strip" role="listbox" aria-label="Slides">
                {slides.map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    role="option"
                    aria-selected={i === cur}
                    className="cs-chip"
                    onClick={() => { setCur(i); if (panel === "pointers") setPanel("slide"); }}
                    onDragOver={canDrop}
                    onDrop={(e) => { setCur(i); dropOn(e, i); }}
                  >
                    <SlideThumb {...view} slide={s} photo={photoOf(s)} index={i} stepNo={steps[i]} width={64} />
                    <span>{i + 1}</span>
                  </button>
                ))}
                {slides.length < 20 && <button type="button" className="cs-chip add" onClick={addSlide} aria-label="Add a slide"><Icon name="plus" size={16} /></button>}
              </div>
              <div className="cs-tools">
                <div className="cs-tools-left">
                  <button type="button" className="icon-btn alt" aria-label="Move slide left" disabled={cur === 0} onClick={() => move(-1)}><Icon name="back" size={16} /></button>
                  <button type="button" className="icon-btn alt cs-flip" aria-label="Move slide right" disabled={cur === slides.length - 1} onClick={() => move(1)}><Icon name="back" size={16} /></button>
                  <button type="button" className="icon-btn alt" aria-label="Duplicate slide" onClick={dupSlide}><Icon name="file" size={16} /></button>
                  <button type="button" className="icon-btn alt" aria-label="Delete slide" onClick={removeSlide}><Icon name="trash" size={16} /></button>
                </div>
                <div className="cs-tools-right">
                  <button type="button" className="btn" disabled={!!exporting} onClick={() => doExport("one")}>{exporting === "one" ? "Exporting…" : "Download slide"}</button>
                  <button type="button" className="btn btn-primary" disabled={!!exporting} onClick={() => doExport("zip")}>{exporting === "zip" ? "Exporting…" : `Download all ${slides.length} (zip)`}</button>
                  <button type="button" className="btn" disabled={!!exporting} onClick={() => doExport("pdf")} title="One page per slide, for LinkedIn">{exporting === "pdf" ? "Exporting…" : "PDF"}</button>
                </div>
              </div>
            </>
          )}
        </div>

        <aside className="cs-right card">
          <div className="seg cs-tabs only-desktop" role="tablist" aria-label="Studio panels">
            {tabs.map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={panel === id} onClick={() => setPanel(id)}>{label}</button>
            ))}
          </div>
          <div className="seg cs-tabs only-mobile" role="tablist" aria-label="Studio panels">
            {mobileTabs.map(([id, label]) => (
              <button key={id} type="button" role="tab" aria-selected={panel === id} onClick={() => setPanel(id)}>{label}</button>
            ))}
          </div>
          {panel === "pointers" && pointersPanel}
          {panel === "slide" && slidePanel}
          {panel === "caption" && captionPanel}
          {panel === "brief" && <div className="only-mobile">{brief}</div>}
          {panel === "photos" && <div className="only-mobile">{photoPanel}</div>}
        </aside>
      </div>

      {exporting && (
        <div className="cs-export" ref={exportRef} aria-hidden="true">
          {slides.map((s, i) => (
            <SlideView key={s.id} {...view} slide={s} photo={photoOf(s)} index={i} stepNo={steps[i]} />
          ))}
        </div>
      )}
    </>
  );
}
