"use client";

import { useRef, useState } from "react";
import { addSocialAnalysis, analyseSocial, deleteSocialAnalysis } from "@/app/strategy-actions";
import { SOCIAL_PLATFORMS, type SocialDigest } from "@/lib/mcif";
import { fmtDay } from "@/lib/dates";
import { useToast } from "../Toast";
import { Thinking, useRun } from "./common";

export type SocialItem = {
  id: string;
  platform: string;
  handle: string | null;
  fileName: string;
  digest: SocialDigest | null;
  createdAt: Date;
};

const PRIORITY = { high: 0, medium: 1, low: 2 } as const;
const platformName = (id: string) => SOCIAL_PLATFORMS.find((p) => p.id === id)?.name ?? id;

export function SocialsSection({ clientId, socials, aiOn, pillarsApproved }: { clientId: string; socials: SocialItem[]; aiOn: boolean; pillarsApproved: boolean }) {
  const [platform, setPlatform] = useState<string>("auto");
  const [over, setOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [analysing, setAnalysing] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const ai = useRun();

  const analyse = (id: string) => {
    setAnalysing(id);
    ai.run(() => analyseSocial(clientId, id), () => setAnalysing(null), "Analysis ready. It now feeds the strategy.");
  };

  const upload = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    if (!/\.json$/i.test(f.name) && f.type !== "application/json") return toast("Upload the .json export from MajorSignal", "error");
    if (f.size > 6_000_000) return toast("That file is too big (6 MB max)", "error");
    setUploading(true);
    try {
      const text = await f.text();
      try {
        JSON.parse(text);
      } catch {
        return toast("That file isn't valid JSON", "error");
      }
      const r = await addSocialAnalysis(clientId, { platform: platform === "auto" ? "" : platform, fileName: f.name, text });
      if (!r.ok) return toast(r.error, "error");
      toast(`Uploaded ${platformName(r.data!.platform)}${r.data!.handle ? ` @${r.data!.handle}` : ""}`);
      if (aiOn) analyse(r.data!.id);
      else ai.run(async () => ({ ok: true }));
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <>
      <div className="sec-head">
        <div>
          <h2>Social analysis</h2>
          <p>
            Upload the MajorSignal analysis (.json) of the client&apos;s Instagram or TikTok. Claude reads it for what already works, what doesn&apos;t and where the
            content opportunities are, and that feeds the audience, positioning, pillars and premise ideas.
          </p>
        </div>
      </div>

      {pillarsApproved && socials.length > 0 && (
        <div className="banner info">Pillars are already approved. New uploads feed the next premises you generate; reopen the pillars to reshape them too.</div>
      )}

      <div className="card soc-upload">
        <div className="soc-plat" role="radiogroup" aria-label="Which account is this">
          <span className="label">Account</span>
          {[{ id: "auto", name: "Detect" }, ...SOCIAL_PLATFORMS].map((p) => (
            <button key={p.id} type="button" className="chip" role="radio" aria-checked={platform === p.id} aria-pressed={platform === p.id} onClick={() => setPlatform(p.id)}>
              {p.name}
            </button>
          ))}
        </div>
        <label
          className={`dropzone soc-drop${over ? " over" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            void upload(e.dataTransfer.files);
          }}
        >
          <input ref={fileRef} type="file" accept=".json,application/json" className="sr-only" onChange={(e) => void upload(e.target.files)} disabled={uploading} />
          <strong>{uploading ? "Uploading…" : "Drop the MajorSignal .json here, or click to choose"}</strong>
          <span className="note">One file per account. Up to 6 MB.</span>
        </label>
        {!aiOn && <p className="note">Claude isn&apos;t connected, so files are stored but not analysed yet.</p>}
      </div>

      {socials.length === 0 && <div className="banner info">No social analysis yet. This step is optional, but ideas get sharper when Claude can see what already performs.</div>}

      {socials.map((x) => (
        <SocialCard
          key={x.id}
          item={x}
          busy={analysing === x.id && ai.pending}
          canAnalyse={aiOn && !ai.pending}
          onAnalyse={() => analyse(x.id)}
          clientId={clientId}
        />
      ))}
    </>
  );
}

function SocialCard({ item: x, busy, canAnalyse, onAnalyse, clientId }: { item: SocialItem; busy: boolean; canAnalyse: boolean; onAnalyse: () => void; clientId: string }) {
  const del = useRun();
  const d = x.digest;
  const opps = d ? [...d.opportunities].sort((a, b) => PRIORITY[a.priority] - PRIORITY[b.priority]) : [];
  return (
    <article className="card soc-card">
      <header className="soc-head">
        <div>
          <h3>
            {platformName(x.platform)}
            {x.handle ? ` · @${x.handle}` : ""}
          </h3>
          <span className="note">
            {x.fileName} · uploaded {fmtDay(x.createdAt)}
          </span>
        </div>
        <div className="row">
          {busy ? (
            <Thinking label="Reading the export" />
          ) : (
            <button type="button" className="btn" disabled={!canAnalyse} onClick={onAnalyse}>
              {d ? "Re-analyse" : "Analyse"}
            </button>
          )}
          <button
            type="button"
            className="btn ghost"
            disabled={del.pending || busy}
            onClick={() => confirm("Remove this analysis? It will stop feeding the strategy.") && del.run(() => deleteSocialAnalysis(clientId, x.id), undefined, "Removed")}
          >
            Remove
          </button>
        </div>
      </header>

      {!d && !busy && <p className="note">Not analysed yet.</p>}
      {d && (
        <>
          <p className="soc-summary">{d.summary}</p>
          <p className="note">{d.account}</p>

          {d.whitespace && (
            <p className="soc-white">
              <b>Open space:</b> {d.whitespace}
            </p>
          )}

          <h4 className="soc-h">Opportunity areas</h4>
          <ul className="soc-opps">
            {opps.map((o, i) => (
              <li key={i}>
                <div className="soc-opp-top">
                  <span className={`pl-mix-level e-${o.priority}`}>{o.priority}</span>
                  <strong>{o.area}</strong>
                </div>
                <p>{o.why}</p>
                <p className="note">
                  <b>Proof:</b> {o.proof} · <b>Formats:</b> {o.formats}
                </p>
              </li>
            ))}
          </ul>

          <div className="alt-grid">
            <div className="soc-col">
              <h4 className="soc-h">Working</h4>
              <ul>{d.working.map((w, i) => <li key={i}>{w.finding} <span className="muted">({w.proof})</span></li>)}</ul>
            </div>
            <div className="soc-col">
              <h4 className="soc-h">Not working</h4>
              <ul>{d.notWorking.map((w, i) => <li key={i}>{w.finding} <span className="muted">({w.proof})</span></li>)}</ul>
            </div>
          </div>

          <details className="soc-more">
            <summary>Audience signals, voice, hooks and gaps</summary>
            {d.audienceSignals.length > 0 && (
              <>
                <h4 className="soc-h">Audience signals</h4>
                <ul>{d.audienceSignals.map((a, i) => <li key={i}>{a}</li>)}</ul>
              </>
            )}
            <h4 className="soc-h">Voice today</h4>
            <p>{d.voice}</p>
            {d.hooksAndCopy && (
              <>
                <h4 className="soc-h">Hooks and copy</h4>
                <p>{d.hooksAndCopy}</p>
              </>
            )}
            {d.gaps.length > 0 && (
              <>
                <h4 className="soc-h">Worth checking</h4>
                <ul>{d.gaps.map((g, i) => <li key={i}>{g}</li>)}</ul>
              </>
            )}
          </details>
        </>
      )}
    </article>
  );
}
