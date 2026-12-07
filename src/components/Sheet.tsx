"use client";

import { useEffect, useRef } from "react";

/** Bottom sheet on phones, right-hand side drawer (400px) from 768px up. */
export function Sheet({
  title,
  onClose,
  children,
  footer,
  labelledBy,
  wide,
  center,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  labelledBy?: string;
  wide?: boolean;
  /** Centred popup on desktop (still a bottom sheet on phones). */
  center?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [onClose]);

  const id = labelledBy ?? "sheet-title";
  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <div className={`sheet${wide ? " wide" : ""}${center ? " center" : ""}`} role="dialog" aria-modal="true" aria-labelledby={id} ref={ref}>
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2 id={id}>{title}</h2>
          <button type="button" className="close-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="sheet-body">{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </>
  );
}
