"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Stage } from "@prisma/client";
import { STAGE_LABEL, STAGE_TONE } from "@/lib/constants";
import { Icon } from "./Icon";

const ORDER: Stage[] = ["idea", "shortlist", "confirmed", "posted", "archived"];

/** Team only: the idea's stage as a pill that opens a short menu to move it. */
export function StageMenu({ stage, onChange }: { stage: Stage; onChange: (s: Stage) => void }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return;
    const r = btnRef.current.getBoundingClientRect();
    const w = 190;
    const h = popRef.current?.offsetHeight ?? 230;
    const left = Math.min(Math.max(8, r.right - w), window.innerWidth - w - 8);
    const top = r.bottom + 6 + h > window.innerHeight - 8 ? Math.max(8, r.top - 6 - h) : r.bottom + 6;
    setPos({ top, left });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // Focus the current stage so arrow keys work straight away.
    popRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    const close = () => setOpen(false);
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!popRef.current?.contains(t) && !btnRef.current?.contains(t)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        btnRef.current?.focus();
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const items = [...(popRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
        const i = items.indexOf(document.activeElement as HTMLButtonElement);
        items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={`pill pill-${STAGE_TONE[stage]} stage-btn`}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Change stage"
      >
        {STAGE_LABEL[stage]} <Icon name="down" size={12} />
      </button>
      {open &&
        createPortal(
          <div ref={popRef} className="tag-pop stage-pop" role="menu" aria-label="Move to" style={pos ?? { visibility: "hidden" }}>
            <div className="tag-pop-head">Move to</div>
            {ORDER.map((s) => (
              <button
                key={s}
                type="button"
                role="menuitemradio"
                aria-checked={s === stage}
                className="stage-opt"
                onClick={() => {
                  setOpen(false);
                  if (s !== stage) onChange(s);
                }}
              >
                <span className={`pill pill-${STAGE_TONE[s]}`}>{STAGE_LABEL[s]}</span>
                {s === stage && <Icon name="check" size={15} />}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
