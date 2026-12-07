"use client";

import { forwardRef, type CSSProperties } from "react";
import { aspectOf, parseMarks, type Slide } from "@/lib/carousel";

export type PhotoRef = { id: string; url: string };

function Marked({ text }: { text: string }) {
  return (
    <>
      {parseMarks(text).map((p, i) =>
        p.mark === "hi" ? <mark key={i} className="sl-hi">{p.t}</mark> : p.mark === "strike" ? <s key={i} className="sl-strike">{p.t}</s> : <span key={i}>{p.t}</span>,
      )}
    </>
  );
}

const lines = (t: string) => t.split("\n").map((l) => l.trimEnd()).filter((l) => l.trim());

function Check() {
  return (
    <span className="sl-box" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="100%" height="100%"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </span>
  );
}

/** One slide at its real export size (e.g. 1080 x 1350). Scale it with a wrapper for previews. */
export const SlideView = forwardRef<
  HTMLDivElement,
  { slide: Slide; aspect: string; accent: string; photo: PhotoRef | null; handle: { name: string; at: string }; index: number; total: number }
>(function SlideView({ slide, aspect, accent, photo, handle, index, total }, ref) {
  const a = aspectOf(aspect);
  const style = { width: a.w, height: a.h, "--sl-accent": accent } as CSSProperties;
  const f = slide.format;
  return (
    <div ref={ref} className={`sl sl-${f}${photo ? " has-photo" : ""}`} style={style} data-tall={a.h / a.w > 1.5 || undefined}>
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="sl-photo" src={photo.url} alt="" crossOrigin="anonymous" draggable={false} />
      ) : (
        <div className="sl-plain" />
      )}

      {f === "notes" && (
        <div className="sl-card sl-notes">
          <div className="sl-notes-bar"><span>‹ Notes</span><span className="sl-dots">•••</span></div>
          {slide.title && <h2><Marked text={slide.title} /></h2>}
          {lines(slide.body).map((l, i) => <p key={i}><Marked text={l} /></p>)}
          {slide.items.length > 0 && (
            <ul>{slide.items.map((it, i) => <li key={i}><Check /><span><Marked text={it} /></span></li>)}</ul>
          )}
        </div>
      )}

      {f === "text" && (
        <div className="sl-chat">
          {slide.title && <div className="sl-chat-head"><span className="sl-chat-av">{slide.title.slice(0, 1).toUpperCase()}</span>{slide.title}</div>}
          {lines(slide.body).map((l, i) => {
            const me = l.trimStart().startsWith(">");
            return <div key={i} className={`sl-bubble${me ? " me" : ""}`}><Marked text={me ? l.trimStart().slice(1).trim() : l} /></div>;
          })}
        </div>
      )}

      {f === "headline" && (
        <div className="sl-head">
          <h2><Marked text={slide.title || slide.body} /></h2>
          {slide.title && slide.body && <p><Marked text={slide.body} /></p>}
        </div>
      )}

      {f === "post" && (
        <div className="sl-card sl-post">
          <div className="sl-post-who">
            <span className="sl-post-av">{handle.name.slice(0, 1).toUpperCase()}</span>
            <span><b>{handle.name}</b><i>@{handle.at}</i></span>
          </div>
          {lines(slide.body || slide.title).map((l, i) => <p key={i}><Marked text={l} /></p>)}
          <div className="sl-post-foot" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg>
            <svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 1 1 3.5 6.6L4 20l1.2-3.6A8 8 0 0 1 4 12z" /></svg>
            <svg viewBox="0 0 24 24"><path d="M7 7h10l-3-3M17 17H7l3 3M17 7v5M7 17v-5" /></svg>
          </div>
        </div>
      )}

      {f === "checklist" && (
        <div className="sl-card sl-check">
          {slide.title && <h2><Marked text={slide.title} /></h2>}
          <ul>{(slide.items.length ? slide.items : lines(slide.body)).map((it, i) => <li key={i}><Check /><span><Marked text={it} /></span></li>)}</ul>
        </div>
      )}

      {f === "quote" && (
        <div className="sl-q">
          <span className="sl-qmark" aria-hidden="true">“</span>
          <p><Marked text={slide.body || slide.title} /></p>
          {slide.body && slide.title && <cite>{slide.title}</cite>}
        </div>
      )}

      {total > 1 && index === 0 && <span className="sl-swipe" aria-hidden="true">Swipe →</span>}
    </div>
  );
});

/** A scaled preview that keeps the slide's real layout. */
export function SlideThumb(props: React.ComponentProps<typeof SlideView> & { width: number }) {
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
