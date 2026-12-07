"use client";

import { forwardRef, type CSSProperties, type ReactNode } from "react";
import { aspectOf, parseMarks, type Slide } from "@/lib/carousel";

export type PhotoRef = { id: string; url: string };

const MARK_TAG = { hi: "mark", strike: "s", bold: "strong", italic: "em" } as const;
function Marked({ text }: { text: string }) {
  return (
    <>
      {parseMarks(text).map((p, i) => {
        if (!p.mark) return <span key={i}>{p.t}</span>;
        const Tag = MARK_TAG[p.mark];
        return <Tag key={i} className={`sl-${p.mark}`}>{p.t}</Tag>;
      })}
    </>
  );
}

const lines = (t: string) => t.split("\n").map((l) => l.trimEnd()).filter((l) => l.trim());
const initial = (t: string) => (t.trim()[0] ?? "•").toUpperCase();

function Tick() {
  return (
    <span className="sl-tick" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </span>
  );
}
function Glass() {
  return (
    <svg className="sl-glass" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zm9 2-4.35-4.35" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" /></svg>
  );
}

const FONT_VAR: Record<string, string> = {
  sans: "var(--sl-ui)",
  display: "'Space Grotesk', var(--sl-ui)",
  serif: "Georgia, 'Times New Roman', serif",
  hand: "'Caveat', 'Comic Sans MS', cursive",
  mono: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace",
};
const JUSTIFY = { top: "flex-start", middle: "center", bottom: "flex-end" } as const;

type Props = {
  slide: Slide;
  aspect: string;
  accent: string;
  photo: PhotoRef | null;
  handle: { name: string; at: string };
  index: number;
  total: number;
  /** For the Step format: which step this is. */
  stepNo?: number;
};

/** One slide at its real export size (e.g. 1080 x 1350). Scale it with a wrapper for previews. */
export const SlideView = forwardRef<HTMLDivElement, Props>(function SlideView({ slide, aspect, accent, photo, handle, index, total, stepNo }, ref) {
  const a = aspectOf(aspect);
  const st = slide.style ?? {};
  const vars: Record<string, string | number> = { "--sl-accent": accent };
  if (st.titleSize) vars["--ts"] = st.titleSize;
  if (st.bodySize) vars["--bs"] = st.bodySize;
  if (st.titleWeight) vars["--tw"] = st.titleWeight;
  if (st.bodyWeight) vars["--bw"] = st.bodyWeight;
  if (st.titleItalic) vars["--tst"] = "italic";
  if (st.bodyItalic) vars["--bst"] = "italic";
  if (st.boxWidth) vars["--box"] = st.boxWidth;
  if (st.font) vars["--ff"] = FONT_VAR[st.font];
  if (st.align) vars["--al"] = st.align;
  const style = { width: a.w, height: a.h, ...vars, ...(st.position ? { justifyContent: JUSTIFY[st.position] } : {}) } as CSSProperties;
  const f = slide.format;
  const T = (cls = "") => (slide.title ? <span className={`sl-t ${cls}`}><Marked text={slide.title} /></span> : null);
  const B = (text: string, key?: number, cls = "") => <span key={key} className={`sl-b ${cls}`}><Marked text={text} /></span>;
  const zoom = st.photoZoom ?? 1;
  const pos = `${st.photoX ?? 50}% ${st.photoY ?? 50}%`;
  // eslint-disable-next-line @next/next/no-img-element
  const img = photo ? <img className="sl-photo" src={photo.url} alt="" draggable={false} style={{ objectPosition: pos, transform: zoom > 1 ? `scale(${zoom})` : undefined, transformOrigin: pos }} /> : null;
  const inPrint = f === "print";

  let body: ReactNode = null;
  switch (f) {
    case "notes":
      body = (
        <div className="sl-el sl-card sl-notes">
          <div className="sl-notes-bar"><span>‹ Notes</span><span>•••</span></div>
          {T("sl-h")}
          {lines(slide.body).map((l, i) => B(l, i, "sl-p"))}
          {slide.items.length > 0 && <ul>{slide.items.map((it, i) => <li key={i}><Tick />{B(it)}</li>)}</ul>}
        </div>
      );
      break;
    case "text":
      body = (
        <div className="sl-el sl-chat">
          {slide.title && <div className="sl-chat-head"><span className="sl-chat-av">{initial(slide.title)}</span>{T()}</div>}
          {lines(slide.body).map((l, i) => {
            const me = l.trimStart().startsWith(">");
            return <div key={i} className={`sl-bubble${me ? " me" : ""}`}>{B(me ? l.trimStart().slice(1).trim() : l)}</div>;
          })}
        </div>
      );
      break;
    case "headline":
      body = (
        <div className="sl-el sl-head">
          {slide.title ? T("sl-h") : B(slide.body, undefined, "sl-h")}
          {slide.title && slide.body && B(slide.body, undefined, "sl-p")}
        </div>
      );
      break;
    case "post":
      body = (
        <div className="sl-el sl-card sl-post">
          <div className="sl-who"><span className="sl-av">{initial(handle.name)}</span><span><b>{handle.name}</b><i>@{handle.at}</i></span></div>
          {slide.title && T("sl-p")}
          {lines(slide.body).map((l, i) => B(l, i, "sl-p"))}
          <div className="sl-post-foot" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg>
            <svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 1 3.5 6.6L4 20l1.2-3.6A8 8 0 0 1 4 12z" /></svg>
            <svg viewBox="0 0 24 24"><path d="M7 7h10l-3-3M17 17H7l3 3M17 7v5M7 17v-5" /></svg>
          </div>
        </div>
      );
      break;
    case "checklist":
      body = (
        <div className="sl-el sl-card sl-check">
          {T("sl-h")}
          <ul>{(slide.items.length ? slide.items : lines(slide.body)).map((it, i) => <li key={i}><Tick />{B(it)}</li>)}</ul>
        </div>
      );
      break;
    case "quote":
      body = (
        <div className="sl-el sl-q">
          <span className="sl-qmark" aria-hidden="true">“</span>
          {B(slide.body || slide.title, undefined, "sl-h")}
          {slide.body && slide.title && <cite>{T()}</cite>}
        </div>
      );
      break;
    case "stat":
      body = (
        <div className="sl-el sl-stat">
          {T("sl-num")}
          {lines(slide.body).map((l, i) => B(l, i, "sl-p"))}
        </div>
      );
      break;
    case "step":
      body = (
        <div className="sl-el sl-card sl-step">
          <span className="sl-step-no">{String(stepNo ?? index).padStart(2, "0")}</span>
          {T("sl-h")}
          {lines(slide.body).map((l, i) => B(l, i, "sl-p"))}
        </div>
      );
      break;
    case "myth":
      body = (
        <div className="sl-el sl-card sl-myth">
          <span className="sl-tag bad">Myth</span>
          {slide.title && <span className="sl-t sl-h sl-myth-t"><Marked text={slide.title} /></span>}
          <hr />
          <span className="sl-tag good">Fact</span>
          {lines(slide.body).map((l, i) => B(l, i, "sl-p"))}
        </div>
      );
      break;
    case "poll":
      body = (
        <div className="sl-el sl-poll">
          <div className="sl-poll-q">{T()}</div>
          <div className="sl-poll-opts">{(slide.items.length ? slide.items : lines(slide.body)).map((o, i) => <div key={i} className="sl-poll-opt">{B(o)}</div>)}</div>
        </div>
      );
      break;
    case "search":
      body = (
        <div className="sl-el sl-search">
          <div className="sl-search-bar"><Glass />{T()}<span className="sl-caret" /></div>
          {(slide.items.length || slide.body) && (
            <ul>{(slide.items.length ? slide.items : lines(slide.body)).map((s, i) => <li key={i}><Glass />{B(s)}</li>)}</ul>
          )}
        </div>
      );
      break;
    case "comment":
      body = (
        <div className="sl-el sl-comment">
          <div className="sl-comment-head"><span className="sl-av sm">{initial(slide.title || "?")}</span><span>Reply to {T()}&apos;s comment</span></div>
          {lines(slide.body).map((l, i) => B(l, i, "sl-p"))}
        </div>
      );
      break;
    case "alerts":
      body = (
        <div className="sl-el sl-alerts">
          {lines(slide.body).map((l, i) => (
            <div key={i} className="sl-alert">
              <span className="sl-app">{initial(slide.title || handle.name)}</span>
              <div>
                <div className="sl-alert-top">{slide.title ? T() : <span className="sl-t">{handle.name}</span>}<i>{i === 0 ? "now" : `${i * 3 + 2}m ago`}</i></div>
                {B(l)}
              </div>
            </div>
          ))}
        </div>
      );
      break;
    case "sticky":
      body = (
        <div className="sl-el sl-sticky">
          {T("sl-h")}
          {lines(slide.body).map((l, i) => B(l, i, "sl-p"))}
        </div>
      );
      break;
    case "print":
      body = (
        <div className="sl-el sl-print">
          <div className="sl-print-photo">{img ?? <div className="sl-print-empty" />}</div>
          <div className="sl-print-cap">{lines(slide.body || slide.title).map((l, i) => B(l, i))}</div>
          {slide.body && slide.title && <div className="sl-print-date">{T()}</div>}
        </div>
      );
      break;
    case "email":
      body = (
        <div className="sl-el sl-card sl-email">
          {T("sl-h")}
          <div className="sl-who"><span className="sl-av">{initial(handle.name)}</span><span><b>{handle.name}</b><i>to me</i></span></div>
          {lines(slide.body).map((l, i) => B(l, i, "sl-p"))}
        </div>
      );
      break;
    case "receipt": {
      const rows = (slide.items.length ? slide.items : []).map((r) => {
        const m = r.split(/\s+[-–—]\s+|\s*\|\s*/);
        return m.length > 1 ? [m.slice(0, -1).join(" - "), m[m.length - 1]] : [r, ""];
      });
      body = (
        <div className="sl-el sl-receipt">
          {T("sl-h")}
          <div className="sl-dash" />
          {rows.map(([l, r], i) => <div key={i} className="sl-row">{B(l)}{r && B(r)}</div>)}
          {slide.body && (<><div className="sl-dash" /><div className="sl-row total">{B(slide.body)}</div></>)}
          <div className="sl-barcode" aria-hidden="true" />
        </div>
      );
      break;
    }
    case "captions":
      body = <div className="sl-el sl-caps">{lines(slide.body || slide.title).map((l, i) => <div key={i}>{B(l)}</div>)}</div>;
      break;
    case "editorial":
      body = (
        <div className="sl-el sl-edit">
          {slide.items[0] && <span className="sl-kicker">{slide.items[0]}</span>}
          {T("sl-h")}
          <span className="sl-rule" />
          {lines(slide.body).map((l, i) => B(l, i, "sl-p"))}
        </div>
      );
      break;
  }

  return (
    <div ref={ref} className={`sl slf-${f}${photo && !inPrint ? " has-photo" : ""}`} style={style} data-tall={a.h / a.w > 1.5 || undefined}>
      {inPrint || !img ? <div className="sl-plain" /> : img}
      {body}
      {total > 1 && index === 0 && <span className="sl-swipe" aria-hidden="true">Swipe →</span>}
    </div>
  );
});

/** A scaled preview that keeps the slide's real layout. */
export function SlideThumb(props: Props & { width: number }) {
  const { width, ...rest } = props;
  const a = aspectOf(rest.aspect);
  const k = width / a.w;
  return (
    <div className="sl-frame" style={{ width, height: a.h * k }}>
      <div style={{ transform: `scale(${k})`, transformOrigin: "0 0" }}>
        <SlideView {...rest} />
      </div>
    </div>
  );
}

/** Step numbers count only Step slides, in order. */
export function stepNumbers(slides: Slide[]) {
  let n = 0;
  return slides.map((s) => (s.format === "step" ? ++n : 0));
}
