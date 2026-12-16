"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { Spring, project, rubberband } from "@/lib/spring";

type Mode = "y" | "x" | "c";
const CENTER_RANGE = 100; // spring units for the centred popup (scale + fade)

/**
 * Bottom sheet on phones (drag the top down to dismiss), right-hand drawer from 768px up,
 * or a centred popup with `center`. Motion is a critically damped spring that starts from
 * the current position, so a sheet can be grabbed again while it is still moving.
 */
export function Sheet({
  title,
  onClose,
  children,
  footer,
  labelledBy,
  wide,
  xl,
  center,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  labelledBy?: string;
  wide?: boolean;
  /** Extra wide drawer on desktop, for long forms like a brief. */
  xl?: boolean;
  /** Centred popup on desktop (still a bottom sheet on phones). */
  center?: boolean;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLDivElement>(null);
  const mode = useRef<Mode>("y");
  const spring = useRef<Spring | null>(null);
  const closing = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const offscreen = () => {
    const el = sheetRef.current;
    if (!el) return 1;
    return mode.current === "y" ? el.offsetHeight : mode.current === "x" ? el.offsetWidth : CENTER_RANGE;
  };

  const apply = (v: number) => {
    const el = sheetRef.current;
    if (!el) return;
    const r = Math.min(1, Math.max(0, v / offscreen()));
    if (mode.current === "y") el.style.transform = `translate3d(0, ${v}px, 0)`;
    else if (mode.current === "x") el.style.transform = `translate3d(${v}px, 0, 0)`;
    else {
      el.style.transform = `translate(-50%, -50%) scale(${1 - 0.05 * r})`;
      el.style.opacity = String(1 - r);
    }
    if (backRef.current) backRef.current.style.opacity = String(1 - r);
  };

  const requestClose = (velocity = 0) => {
    if (closing.current) return;
    closing.current = true;
    spring.current?.to(offscreen(), { damping: 1, response: 0.3, velocity }, () => onCloseRef.current());
  };
  const closeRef = useRef(requestClose);
  closeRef.current = requestClose;

  // Place the sheet off-screen before the first paint, then spring it in.
  useLayoutEffect(() => {
    const phone = window.matchMedia("(max-width: 767.98px)").matches;
    mode.current = phone ? "y" : center ? "c" : "x";
    const s = new Spring(offscreen(), apply);
    spring.current = s;
    apply(s.value);
    s.to(0, { damping: 1, response: phone ? 0.35 : 0.3 });
    return () => s.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, []);

  // Drag-to-dismiss on phones: 1:1 tracking from where it was grabbed, rubber-band upwards,
  // and on release project the flick to decide between closing and settling back.
  const drag = useRef<{ id: number; grab: number; hist: { y: number; t: number }[] } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    if (mode.current !== "y" || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button, a, input, select, textarea")) return;
    const s = spring.current;
    if (!s) return;
    s.stop();
    closing.current = false; // grabbing a closing sheet takes it back
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already gone */
    }
    drag.current = { id: e.pointerId, grab: e.clientY - s.value, hist: [{ y: e.clientY, t: e.timeStamp }] };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const raw = e.clientY - d.grab;
    spring.current?.set(raw < 0 ? rubberband(raw, offscreen()) : raw);
    d.hist.push({ y: e.clientY, t: e.timeStamp });
    if (d.hist.length > 6) d.hist.shift();
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const s = spring.current;
    if (!s) return;
    const recent = d.hist.filter((p) => e.timeStamp - p.t < 100);
    const first = recent[0] ?? d.hist[d.hist.length - 1];
    const last = d.hist[d.hist.length - 1];
    const dt = (last.t - first.t) / 1000;
    const velocity = dt > 0 ? (last.y - first.y) / dt : 0;
    const resting = s.value + project(velocity);
    if (resting > offscreen() * 0.5) requestClose(velocity);
    else s.to(0, { damping: 0.8, response: 0.3, velocity });
  };

  const id = labelledBy ?? "sheet-title";
  const grabProps = { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp };
  return (
    <>
      <div className="sheet-backdrop" ref={backRef} onClick={() => requestClose()} />
      <div className={`sheet${wide ? " wide" : ""}${xl ? " xl" : ""}${center ? " center" : ""}`} role="dialog" aria-modal="true" aria-labelledby={id} ref={sheetRef}>
        <div className="sheet-grab" {...grabProps}>
          <div className="sheet-grip" />
          <div className="sheet-head">
            <h2 id={id}>{title}</h2>
            <button type="button" className="close-btn" onClick={() => requestClose()} aria-label="Close">
              ×
            </button>
          </div>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </>
  );
}
