"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "./Icon";

type Step = {
  /** Matches a `data-tour` attribute. No target = a centred card over the dimmed page. */
  target?: string;
  title: string;
  body: string;
};

type Box = { top: number; left: number; width: number; height: number };

const PAD = 6;
const GAP = 14;
const EDGE = 16;
const CARD_W = 340;

export function tourSteps(firstName: string): Step[] {
  return [
    {
      title: `Welcome to ContentLab, ${firstName}`,
      body: "This is where your content gets made with us. Here's a one-minute tour of where to click first.",
    },
    {
      target: "stats",
      title: "Start here: what needs you",
      body: "Your home page counts the edits waiting for your review and the ideas waiting for your approval. Tap a number to jump straight in.",
    },
    {
      target: "brief",
      title: "Send us a brief",
      body: "Pick Edit only if you have the footage and the idea, or Edit + Idea if you'd like us to come up with the idea. Paste your Drive link and send. Only the name and the footage link are required.",
    },
    {
      target: "ideas",
      title: "Approve ideas and shot lists",
      body: "Your briefs and the ideas we pitch live here. Approve an idea or ask for changes in one click, and leave comments the whole team can see.",
    },
    {
      target: "edits",
      title: "Review edits on the video",
      body: "When a cut is ready it lands here. Pause anywhere to leave a comment pinned to that second, draw on the frame, then approve when it's right.",
    },
    {
      target: "documents",
      title: "Your files in one place",
      body: "Share raw footage, logos, fonts and anything else we need with our team here.",
    },
    {
      title: "You're all set",
      body: "You can replay this tour any time from Take the tour in the menu.",
    },
  ];
}

/** The first matching element that is actually on screen (the sidebar and the phone bar both carry targets). */
function findTarget(name: string): HTMLElement | null {
  const els = document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`);
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.right > 0 && r.left < window.innerWidth) return el;
  }
  return null;
}

const same = (a: Box | null, b: Box | null) =>
  a === b || (!!a && !!b && a.top === b.top && a.left === b.left && a.width === b.width && a.height === b.height);

export function ClientTour({ firstName, onClose }: { firstName: string; onClose: () => void }) {
  const steps = tourSteps(firstName);
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [cardH, setCardH] = useState(220);
  const cardRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const step = steps[i];
  const last = i === steps.length - 1;

  // Bring the target into view when the step changes.
  useEffect(() => {
    if (!step.target) return;
    const el = findTarget(step.target);
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.top < EDGE || r.bottom > window.innerHeight - EDGE) {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    }
  }, [step.target]);

  // Follow the target every frame, so scrolling, resizing and late layout never leave the spotlight behind.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const el = step.target ? findTarget(step.target) : null;
      let next: Box | null = null;
      if (el) {
        const r = el.getBoundingClientRect();
        next = { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 };
      }
      setBox((prev) => (same(prev, next) ? prev : next));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [step.target]);

  useLayoutEffect(() => {
    if (cardRef.current) setCardH(cardRef.current.offsetHeight);
  }, [i, box]);

  useEffect(() => {
    primaryRef.current?.focus({ preventScroll: true });
  }, [i]);

  const next = useCallback(() => (last ? onClose() : setI((n) => n + 1)), [last, onClose]);
  const back = useCallback(() => setI((n) => Math.max(0, n - 1)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") back();
      else if (e.key === "Tab" && cardRef.current) {
        // Keep focus inside the card.
        const f = cardRef.current.querySelectorAll<HTMLElement>("button");
        if (!f.length) return;
        const first = f[0];
        const end = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          end.focus();
        } else if (!e.shiftKey && document.activeElement === end) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [next, back, onClose]);

  // Place the card beside the spotlight: to the right of sidebar items, otherwise below (or above if it won't fit).
  const vw = typeof window === "undefined" ? 1280 : window.innerWidth;
  const vh = typeof window === "undefined" ? 800 : window.innerHeight;
  const w = Math.min(CARD_W, vw - EDGE * 2);
  let top: number;
  let left: number;
  if (!box) {
    top = (vh - cardH) / 2;
    left = (vw - w) / 2;
  } else if (box.left + box.width < vw * 0.3 && box.left + box.width + GAP + w <= vw - EDGE) {
    left = box.left + box.width + GAP;
    top = box.top + box.height / 2 - cardH / 2;
  } else {
    left = box.left + box.width / 2 - w / 2;
    top = box.top + box.height + GAP;
    if (top + cardH > vh - EDGE) top = box.top - GAP - cardH;
  }
  left = Math.min(Math.max(left, EDGE), vw - w - EDGE);
  top = Math.min(Math.max(top, EDGE), vh - cardH - EDGE);

  // With no target, the hole shrinks to nothing in the middle and the whole page dims.
  const hole = box ?? { top: vh / 2, left: vw / 2, width: 0, height: 0 };

  return (
    <div className="tour" aria-hidden={false}>
      {/* Swallows clicks so the page can't be used mid-tour. */}
      <div className="tour-block" />
      <div
        className="tour-hole"
        style={{ top: hole.top, left: hole.left, width: hole.width, height: hole.height, borderRadius: box ? 14 : 0 }}
      />
      <div
        ref={cardRef}
        className="tour-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={{ top, left, width: w }}
      >
        <button type="button" className="tour-x" onClick={onClose} aria-label="Close the tour">
          <Icon name="x" size={16} />
        </button>
        <div key={i} className="tour-body">
          {i > 0 && !last && (
            <span className="tour-count">
              Step {i} of {steps.length - 2}
            </span>
          )}
          <h2 id={titleId}>{step.title}</h2>
          <p>{step.body}</p>
        </div>
        <div className="tour-foot">
          <div className="tour-dots" aria-hidden="true">
            {steps.map((_, n) => (
              <span key={n} data-on={n === i} />
            ))}
          </div>
          {i === 0 ? (
            <button type="button" className="btn" onClick={onClose}>
              Skip
            </button>
          ) : (
            !last && (
              <button type="button" className="btn" onClick={back}>
                Back
              </button>
            )
          )}
          <button ref={primaryRef} type="button" className="btn btn-primary" onClick={next}>
            {i === 0 ? "Show me around" : last ? "Done" : "Next"}
            {!last && i > 0 && <Icon name="next" size={14} />}
          </button>
        </div>
      </div>
    </div>
  );
}
