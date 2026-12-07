"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { setPlatforms } from "@/app/strategy-actions";
import { PLATFORMS, type PlatformId } from "@/lib/mcif";
import { Icon } from "../Icon";
import { useRun } from "./common";

/** Simple marks so each tile is recognisable at a glance. */
export function PlatformGlyph({ id, size = 22 }: { id: string; size?: number }) {
  const p = { width: size, height: size, viewBox: "0 0 24 24", "aria-hidden": true } as const;
  const line = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  const word = (t: string, fs = 11) => (
    <svg {...p}>
      <rect x="2.5" y="2.5" width="19" height="19" rx="5" {...line} />
      <text x="12" y="16" textAnchor="middle" fontSize={fs} fontWeight="700" fill="currentColor" fontFamily="system-ui, sans-serif">{t}</text>
    </svg>
  );
  switch (id as PlatformId) {
    case "tiktok":
      return (
        <svg {...p}>
          <path d="M14 3v11.5a3.5 3.5 0 1 1-3.5-3.5" {...line} />
          <path d="M14 3c.4 2.6 2.2 4.4 5 4.6" {...line} />
        </svg>
      );
    case "instagram":
      return (
        <svg {...p}>
          <rect x="3" y="3" width="18" height="18" rx="5" {...line} />
          <circle cx="12" cy="12" r="4" {...line} />
          <circle cx="17.2" cy="6.8" r="1" fill="currentColor" />
        </svg>
      );
    case "linkedin":
      return word("in");
    case "youtube":
      return (
        <svg {...p}>
          <rect x="2.5" y="5" width="19" height="14" rx="4" {...line} />
          <path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor" />
        </svg>
      );
    case "facebook":
      return word("f", 13);
    case "threads":
      return word("@", 12);
    default:
      return word("?");
  }
}

export function PlatformsSection({
  clientId,
  platforms,
  locked,
  pillarsApproved,
}: {
  clientId: string;
  platforms: string[];
  locked: boolean;
  pillarsApproved: boolean;
}) {
  const [picked, setPicked] = useState<string[]>(platforms);
  useEffect(() => setPicked(platforms), [platforms]);
  const save = useRun();
  const editable = !locked && !pillarsApproved;

  const toggle = (id: string) => {
    const next = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id];
    setPicked(next);
    save.run(() => setPlatforms(clientId, next));
  };

  return (
    <>
      <div className="sec-head">
        <div>
          <h2>Platforms</h2>
          <p>Where this content will run. Pillars, series and premises are shaped for each one, because the same subject plays differently on TikTok and LinkedIn.</p>
        </div>
      </div>

      {locked && <div className="banner info">Approve a positioning to choose platforms.</div>}
      {pillarsApproved && <div className="banner info">Pillars were approved for these platforms. Reopen the pillars to change them.</div>}

      {!locked && (
        <>
          <div className="plat-grid" role="group" aria-label="Platforms">
            {PLATFORMS.map((x) => {
              const on = picked.includes(x.id);
              return (
                <button
                  key={x.id}
                  type="button"
                  className={`plat-tile${on ? " on" : ""}`}
                  aria-pressed={on}
                  disabled={!editable}
                  onClick={() => toggle(x.id)}
                >
                  <span className="plat-icon"><PlatformGlyph id={x.id} /></span>
                  <span className="plat-name">{x.name}</span>
                  <span className="plat-hint">{x.hint}</span>
                  <span className="plat-check" aria-hidden="true">{on && <Icon name="check" size={13} />}</span>
                </button>
              );
            })}
          </div>
          <div className="plat-foot">
            <span className="note" aria-live="polite">
              {picked.length ? `${picked.length} selected` : "Pick at least one to unlock pillars."}
            </span>
            {picked.length > 0 && (
              <Link href={`/c/${clientId}/strategy?s=pillars`} className="btn btn-primary" scroll={false}>
                Continue to pillars
              </Link>
            )}
          </div>
        </>
      )}
    </>
  );
}
