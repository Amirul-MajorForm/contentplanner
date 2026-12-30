"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Format, Platform, Stage } from "@prisma/client";
import { setClientHandle } from "@/app/feed-actions";
import { FORMAT_LABEL } from "@/lib/constants";
import { fmtDay } from "@/lib/dates";
import { initials } from "@/lib/avatar";
import { Icon } from "./Icon";
import { PageHeader } from "./PageHeader";
import { useRun } from "./strategy/common";

export type FeedTile = {
  id: string;
  title: string;
  format: Format;
  platforms: Platform[];
  stage: Stage;
  postDate: string | null;
  thumbUrl: string | null;
  editId: string | null;
  approved: boolean;
  caption: string | null;
};

type Net = "ig" | "tiktok";
const NETS: { id: Net; label: string }[] = [
  { id: "ig", label: "Instagram" },
  { id: "tiktok", label: "TikTok" },
];

const onNet = (t: FeedTile, net: Net) => t.platforms.length === 0 || t.platforms.includes(net);
const isPlanned = (t: FeedTile) => t.stage !== "posted";
const unconfirmed = (t: FeedTile) => t.stage === "idea" || t.stage === "shortlist";

export function FeedPreview({
  clientId,
  clientName,
  handles,
  tiles,
  isTeam,
  undated,
}: {
  clientId: string;
  clientName: string;
  handles: Record<Net, string | null>;
  tiles: FeedTile[];
  isTeam: boolean;
  undated: number;
}) {
  const [net, setNet] = useState<Net>("ig");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("cl.feed.net");
      if (saved === "ig" || saved === "tiktok") setNet(saved);
    } catch {}
  }, []);
  const pick = (n: Net) => {
    setNet(n);
    try {
      localStorage.setItem("cl.feed.net", n);
    } catch {}
  };

  const shown = tiles.filter((t) => onNet(t, net));
  const planned = shown.filter(isPlanned);
  const upNext = [...planned].filter((t) => t.postDate).sort((a, b) => Date.parse(a.postDate!) - Date.parse(b.postDate!));
  const href = (t: FeedTile) => (t.editId ? `/c/${clientId}/edits/${t.editId}` : `/c/${clientId}/ideas/${t.id}`);

  const netSeg = (
    <div className="seg" role="tablist" aria-label="Platform">
      {NETS.map((n) => (
        <button key={n.id} type="button" role="tab" aria-selected={net === n.id} onClick={() => pick(n.id)}>
          {n.label}
        </button>
      ))}
    </div>
  );

  return (
    <>
      <PageHeader
        title="Feed preview"
        sub={`${clientName} · planned posts as they'll appear`}
        action={<div className="only-desktop">{netSeg}</div>}
      />
      <div className="content feed-page">
        <div className="only-mobile feed-net">{netSeg}</div>
        <div className={`phone-mock net-${net}`}>
          <Profile net={net} clientId={clientId} clientName={clientName} handle={handles[net]} count={shown.length} isTeam={isTeam} />
          {shown.length === 0 ? (
            <div className="feed-empty">
              {isTeam
                ? `No ${net === "ig" ? "Instagram" : "TikTok"} posts with a target post date yet. Set one on an idea's brief and it shows up here.`
                : "Nothing planned for this profile yet."}
            </div>
          ) : (
            <ul className="feed-grid" aria-label={`${net === "ig" ? "Instagram" : "TikTok"} grid preview, newest first`}>
              {shown.map((t) => (
                <li key={t.id}>
                  <Link href={href(t)} className={`tile${unconfirmed(t) ? " tentative" : ""}`} title={t.title}>
                    {t.thumbUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={t.thumbUrl} alt="" loading="lazy" />
                    ) : (
                      <span className="tile-ph">
                        <span className="tile-ph-format">{FORMAT_LABEL[t.format]}</span>
                        <span className="tile-ph-title">{t.title}</span>
                      </span>
                    )}
                    {net === "ig" && t.format === "carousel" && <span className="tile-glyph" aria-hidden="true"><CarouselGlyph /></span>}
                    {net === "ig" && (t.format === "reel" || t.format === "tiktok" || t.format === "video") && <span className="tile-glyph" aria-hidden="true"><PlayGlyph /></span>}
                    {net === "tiktok" && (
                      <span className="tile-foot">
                        <PlayGlyph /> {isPlanned(t) && t.postDate ? fmtShort(t.postDate) : "Posted"}
                      </span>
                    )}
                    {net === "ig" && isPlanned(t) && <span className="tile-date">{t.postDate ? fmtShort(t.postDate) : "Planned"}</span>}
                    {unconfirmed(t) && <span className="tile-flag">Idea</span>}
                    <span className="sr-only">
                      {t.title}, {FORMAT_LABEL[t.format]}, {isPlanned(t) ? (t.postDate ? `planned for ${fmtDay(t.postDate)}` : "planned") : "posted"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <aside className="card feed-side" aria-label="Posting schedule">
          <h2>Up next</h2>
          {upNext.length === 0 ? (
            <p className="note">No upcoming posts on {net === "ig" ? "Instagram" : "TikTok"}.</p>
          ) : (
            <ol className="feed-next">
              {upNext.map((t) => (
                <li key={t.id}>
                  <Link href={href(t)}>
                    <span className="fn-date">{fmtDay(t.postDate)}</span>
                    <span className="fn-title">{t.title}</span>
                    <span className="fn-meta">
                      {FORMAT_LABEL[t.format]}
                      {unconfirmed(t) ? " · Not confirmed yet" : t.approved ? " · Edit approved" : t.editId ? " · Edit in progress" : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          )}
          <p className="note feed-key">
            Newest posts sit top left, like on the app. Tiles show the cover frame once an edit has a thumbnail.
            {isTeam && undated > 0 && ` ${undated} confirmed or shortlisted idea${undated === 1 ? " has" : "s have"} no target post date yet.`}
          </p>
        </aside>
      </div>
    </>
  );
}

function fmtShort(iso: string) {
  return fmtDay(iso).split(" ").slice(1).join(" ");
}

function Profile({
  net,
  clientId,
  clientName,
  handle,
  count,
  isTeam,
}: {
  net: Net;
  clientId: string;
  clientName: string;
  handle: string | null;
  count: number;
  isTeam: boolean;
}) {
  const mark = <span className="pm-avatar">{initials(clientName)}</span>;
  const name = <Handle key={net} net={net} clientId={clientId} handle={handle} fallback={clientName} isTeam={isTeam} />;
  if (net === "tiktok") {
    return (
      <div className="pm-head pm-tiktok">
        {mark}
        {name}
        <div className="pm-stats">
          <span>
            <b>{count}</b> posts
          </span>
        </div>
        <div className="pm-name">{clientName}</div>
        <div className="pm-tabs" aria-hidden="true">
          <span className="on"><Icon name="grid" size={16} /></span>
        </div>
      </div>
    );
  }
  return (
    <div className="pm-head pm-ig">
      <div className="pm-row">
        {mark}
        <div className="pm-col">
          {name}
          <div className="pm-stats">
            <span>
              <b>{count}</b> posts
            </span>
          </div>
        </div>
      </div>
      <div className="pm-name">{clientName}</div>
      <div className="pm-tabs" aria-hidden="true">
        <span className="on"><Icon name="grid" size={16} /></span>
        <span><PlayGlyph /></span>
      </div>
    </div>
  );
}

function Handle({
  net,
  clientId,
  handle,
  fallback,
  isTeam,
}: {
  net: Net;
  clientId: string;
  handle: string | null;
  fallback: string;
  isTeam: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(handle ?? "");
  const save = useRun();
  const shown = handle ? (net === "tiktok" ? `@${handle}` : handle) : fallback.toLowerCase().replace(/[^a-z0-9._]/g, "");
  if (!isTeam) return <div className="pm-handle">{shown}</div>;
  if (editing)
    return (
      <form
        className="pm-handle-edit"
        onSubmit={(e) => {
          e.preventDefault();
          save.run(() => setClientHandle(clientId, net, value), () => setEditing(false));
        }}
      >
        <label className="sr-only" htmlFor={`handle-${net}`}>{net === "ig" ? "Instagram" : "TikTok"} handle</label>
        <span className="pm-at">@</span>
        <input id={`handle-${net}`} className="input" autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder="handle" autoComplete="off" />
        <button type="submit" className="btn btn-primary" disabled={save.pending}>Save</button>
        <button type="button" className="btn" onClick={() => setEditing(false)}>Cancel</button>
      </form>
    );
  return (
    <button type="button" className="pm-handle pm-handle-btn" onClick={() => setEditing(true)} title="Edit handle">
      {handle ? shown : `Add ${net === "ig" ? "Instagram" : "TikTok"} handle`} <Icon name="pencil" size={13} />
    </button>
  );
}

function PlayGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M8 5.5v13l11-6.5z" />
    </svg>
  );
}
function CarouselGlyph() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <rect x="7" y="7" width="13" height="13" rx="2" />
      <path d="M4 16V6a2 2 0 0 1 2-2h10" />
    </svg>
  );
}
