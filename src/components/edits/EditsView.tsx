"use client";

import Link from "next/link";
import { useState } from "react";
import type { EditStatus } from "@prisma/client";
import { EDIT_STATUSES, EDIT_STATUS_LABEL, EDIT_STATUS_TONE, fmtTime } from "@/lib/constants";
import { fmtAge } from "@/lib/dates";
import { Icon } from "../Icon";
import { useShell } from "../Shell";
import { UploadSheet } from "./UploadSheet";

export type EditCardData = {
  id: string;
  title: string;
  status: EditStatus;
  idea: { id: string; title: string } | null;
  version: number;
  versions: number;
  thumbUrl: string | null;
  durationSec: number | null;
  openComments: number;
  approvedVersion: number | null;
  updatedAt: Date;
};

export function EditCards({ clientId, edits, showIdea = true }: { clientId: string; edits: EditCardData[]; showIdea?: boolean }) {
  return (
    <div className="edit-grid">
      {edits.map((e) => (
        <Link key={e.id} href={`/c/${clientId}/edits/${e.id}`} className="card edit-card">
          <div className="edit-thumb">
            {e.thumbUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={e.thumbUrl} alt="" loading="lazy" />
            ) : (
              <Icon name="video" size={28} />
            )}
            {e.durationSec != null && <span className="edit-dur">{fmtTime(e.durationSec)}</span>}
            <span className="edit-ver">v{e.version}</span>
          </div>
          <div className="edit-body">
            <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
              <span className="edit-title">{e.title}</span>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <span className={`pill pill-${EDIT_STATUS_TONE[e.status]}`}>
                {EDIT_STATUS_LABEL[e.status]}
                {e.status === "approved" && e.approvedVersion && e.approvedVersion !== e.version ? ` (v${e.approvedVersion})` : ""}
              </span>
              {e.openComments > 0 && <span className="pill pill-warn">{e.openComments} open</span>}
            </div>
            <div className="meta">
              {showIdea && (e.idea ? e.idea.title : "Not linked to an idea")}
              {showIdea ? " · " : ""}
              {e.versions > 1 ? `${e.versions} versions · ` : ""}updated {fmtAge(e.updatedAt)}
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}

export function EditsView({
  clientId,
  clientName,
  edits,
  ideas,
  storageOn,
}: {
  clientId: string;
  clientName: string;
  edits: EditCardData[];
  ideas: { id: string; title: string }[];
  storageOn: boolean;
}) {
  const { openDrawer } = useShell();
  const [status, setStatus] = useState<EditStatus | "all">("all");
  const [link, setLink] = useState<"all" | "linked" | "unlinked">("all");
  const [upload, setUpload] = useState(false);
  const shown = edits.filter(
    (e) => (status === "all" || e.status === status) && (link === "all" || (link === "linked" ? e.idea : !e.idea)),
  );
  const count = (s: EditStatus) => edits.filter((e) => e.status === s).length;

  return (
    <>
      <header className="header">
        <div className="header-row">
          <button type="button" className="icon-btn alt only-mobile" onClick={openDrawer} aria-label="Open menu">
            <Icon name="menu" size={20} />
          </button>
          <div className="header-title">
            <h1>Edits &amp; Approvals</h1>
            <div className="sub">{clientName} · videos, versions and review</div>
          </div>
          <button type="button" className="btn btn-primary" disabled={!storageOn} onClick={() => setUpload(true)}>
            <Icon name="plus" /> <span className="only-desktop">Upload edit</span><span className="only-mobile">Upload</span>
          </button>
        </div>
        <div className="seg" role="group" aria-label="Filter by status" style={{ marginTop: 12 }}>
          <button type="button" aria-pressed={status === "all"} onClick={() => setStatus("all")}>
            All<span className="count">{edits.length}</span>
          </button>
          {EDIT_STATUSES.map((s) => (
            <button key={s.id} type="button" aria-pressed={status === s.id} onClick={() => setStatus(s.id)}>
              {s.label}
              <span className="count">{count(s.id)}</span>
            </button>
          ))}
        </div>
      </header>
      <div className="content">
        {!storageOn && (
          <div className="banner warn">
            Video storage isn&apos;t set up yet. Add a Railway Storage Bucket and its variables (BUCKET, ENDPOINT, ACCESS_KEY_ID, SECRET_ACCESS_KEY,
            REGION) to the web service to turn on uploads.
          </div>
        )}
        {edits.length > 0 && (
          <div className="chips" role="group" aria-label="Filter by idea">
            {(
              [
                ["all", "All videos"],
                ["linked", "Linked to an idea"],
                ["unlinked", "Not linked"],
              ] as const
            ).map(([id, label]) => (
              <button key={id} type="button" className="chip" aria-pressed={link === id} onClick={() => setLink(id)}>
                {label}
              </button>
            ))}
          </div>
        )}
        {edits.length === 0 ? (
          <div className="card empty">
            No edits yet. Upload a cut to review it with the team: comment at exact moments, add new versions and approve.
          </div>
        ) : shown.length === 0 ? (
          <div className="card empty">Nothing matches this filter.</div>
        ) : (
          <EditCards clientId={clientId} edits={shown} />
        )}
      </div>
      {upload && <UploadSheet clientId={clientId} ideas={ideas} onClose={() => setUpload(false)} />}
    </>
  );
}
