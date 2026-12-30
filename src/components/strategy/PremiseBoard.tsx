"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Format, Platform, PremiseStatus, Stage } from "@prisma/client";
import {
  craftPremise,
  critiquePremise,
  generatePremises,
  refinePremise,
  sendPremiseToIdeas,
  setPremiseRejected,
} from "@/app/strategy-actions";
import { IDEA_FORMATS, IDEA_PLATFORMS, FORMAT_LABEL, PLATFORM_LABEL, STAGE_LABEL, toIdeaFormat } from "@/lib/constants";
import { CRITERIA, premiseBand, type Craft, type Critique } from "@/lib/mcif";
import { Sheet } from "../Sheet";
import { EvidenceChips, StrategyHeader, Thinking, useRun } from "./common";

export type PremiseCard = {
  id: string;
  status: PremiseStatus;
  title: string;
  premise: string;
  pillar: string;
  objective: string;
  mechanism: string;
  structure: string;
  format: Format;
  audiencePayoff: string;
  whyClient: string;
  evidenceCodes: number[];
  craft: Craft | null;
  critique: Critique | null;
  score: number | null;
  revisions: number;
  strategyVersion: number;
  idea: { id: string; stage: Stage } | null;
};

type Props = {
  clientId: string;
  clientName: string;
  aiOn: boolean;
  progress: boolean[];
  ready: boolean;
  basis: { positioning: string | null; version: number };
  lookup: Record<number, string>;
  premises: PremiseCard[];
};

const COLUMNS: { id: PremiseStatus; label: string; empty: string }[] = [
  { id: "drafted", label: "Drafted", empty: "New premises land here." },
  { id: "needs_work", label: "Needs work", empty: "Premises under 40/50 or with a failed gate." },
  { id: "ready", label: "Ready", empty: "Premises that pass the critic." },
  { id: "sent", label: "In Ideas", empty: "Sent premises show their idea's stage." },
];

const DEFAULT_PLATFORMS: Record<Format, Platform[]> = {
  reel: ["ig"],
  tiktok: ["tiktok"],
  carousel: ["ig"],
  static: ["ig"],
  video: ["ig", "tiktok"],
};

export function PremiseBoard(p: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [mode, setMode] = useState<"detail" | "send">("detail");
  const [showRejected, setShowRejected] = useState(false);
  const [notes, setNotes] = useState("");
  const gen = useRun();
  const critic = useRun();
  const [busyId, setBusyId] = useState<string | null>(null);

  const open = (id: string, m: "detail" | "send" = "detail") => {
    setMode(m);
    setOpenId(id);
  };
  const current = p.premises.find((x) => x.id === openId) ?? null;
  const rejected = p.premises.filter((x) => x.status === "rejected");

  const runCritic = (id: string) => {
    setBusyId(id);
    critic.run(() => critiquePremise(id), (d) => setBusyId(null), undefined);
  };

  return (
    <>
      <StrategyHeader clientId={p.clientId} clientName={p.clientName} view="premises" progress={p.progress} aiOn={p.aiOn} />
      <div className="content">
        {!p.ready ? (
          <div className="card card-pad stack" style={{ maxWidth: 640 }}>
            <h2 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 18 }}>Approve the strategy first</h2>
            <p style={{ margin: 0, color: "var(--text-secondary)" }}>
              Premises are generated from the approved audience, positioning and pillars, so ideas stay on strategy. Finish those in the Brain.
            </p>
            <Link href={`/c/${p.clientId}/strategy?s=pillars`} className="btn btn-primary" style={{ alignSelf: "flex-start" }}>
              Open the Brain
            </Link>
          </div>
        ) : (
          <>
            <div className="card gen-bar">
              <span className="pill pill-live">{p.basis.positioning ? `Positioning: ${p.basis.positioning}` : "Strategy approved"}</span>
              <span className="pill pill-ended">Strategy v{p.basis.version}</span>
              <span className="note" style={{ marginRight: "auto" }}>Critic: 10 criteria, ready at 40/50</span>
              {gen.pending ? (
                <Thinking label="Generating 6 premises" />
              ) : (
                <form
                  className="row"
                  style={{ flex: "1 1 320px" }}
                  onSubmit={(e) => {
                    e.preventDefault();
                    gen.run(() => generatePremises(p.clientId, notes), () => setNotes(""), "New premises added to Drafted");
                  }}
                >
                  <label htmlFor="gen-notes" className="sr-only">Direction for this batch</label>
                  <input id="gen-notes" className="input" style={{ flex: 1, minWidth: 0 }} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional direction for this batch" />
                  <button type="submit" className="btn btn-primary" disabled={!p.aiOn}>
                    Generate 6
                  </button>
                </form>
              )}
            </div>

            <div className="board">
              {COLUMNS.map((col) => {
                const items = p.premises.filter((x) => x.status === col.id);
                return (
                  <section key={col.id} className="col" aria-label={col.label}>
                    <h2>
                      {col.label} <span>{items.length}</span>
                    </h2>
                    {items.length === 0 && <div className="col-empty">{col.empty}</div>}
                    {items.map((x) => (
                      <Card
                        key={x.id}
                        x={x}
                        clientId={p.clientId}
                        busy={busyId === x.id && critic.pending}
                        onOpen={() => open(x.id)}
                        onCritic={() => runCritic(x.id)}
                        onSend={() => open(x.id, "send")}
                        disabled={!p.aiOn || critic.pending}
                      />
                    ))}
                  </section>
                );
              })}
            </div>

            {rejected.length > 0 && (
              <div className="stack">
                <button type="button" className="btn-link" style={{ alignSelf: "flex-start" }} onClick={() => setShowRejected((v) => !v)}>
                  {showRejected ? "Hide" : "Show"} rejected ({rejected.length})
                </button>
                {showRejected && (
                  <div className="alt-grid">
                    {rejected.map((x) => (
                      <button key={x.id} type="button" className="card p-card sent" onClick={() => open(x.id)}>
                        <span className="t">{x.title}</span>
                        <span className="m">{x.pillar}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {current &&
        (mode === "send" ? (
          <SendSheet x={current} clientId={p.clientId} onClose={() => setOpenId(null)} onBack={() => setMode("detail")} />
        ) : (
          <DetailSheet x={current} clientId={p.clientId} aiOn={p.aiOn} lookup={p.lookup} onClose={() => setOpenId(null)} onSend={() => setMode("send")} />
        ))}
    </>
  );
}

function ScoreBars({ c }: { c: Critique }) {
  return (
    <div className="bars" aria-label="Critic scores per criterion">
      {c.scores.map((s) => (
        <span key={s.criterion} data-s={s.score} title={`${s.criterion}: ${s.score}/5`} />
      ))}
    </div>
  );
}

function Card({
  x,
  clientId,
  busy,
  disabled,
  onOpen,
  onCritic,
  onSend,
}: {
  x: PremiseCard;
  clientId: string;
  busy: boolean;
  disabled: boolean;
  onOpen: () => void;
  onCritic: () => void;
  onSend: () => void;
}) {
  const band = premiseBand(x.score);
  const failed = x.critique?.gates.filter((g) => g.status === "fail") ?? [];
  const weak = x.critique?.scores.filter((s) => s.score <= 2).map((s) => s.criterion) ?? [];
  return (
    <article className={`card p-card ${x.status === "sent" ? "sent" : ""}`} style={x.status === "ready" ? { borderColor: "var(--accent)" } : undefined}>
      <div className="p-top">
        <span>{x.pillar}</span>
        {x.score != null && <span className={`score ${band}`}>{x.score}/50</span>}
      </div>
      <button type="button" className="btn-link" style={{ color: "var(--text-primary)", textAlign: "left", fontSize: 14, lineHeight: 1.35 }} onClick={onOpen}>
        {x.title}
      </button>
      <div className="m">
        {x.mechanism} · {FORMAT_LABEL[x.format]}
        {x.craft ? " · drafted" : ""}
        {x.revisions ? ` · rev ${x.revisions}` : ""}
      </div>
      {x.critique && x.status !== "sent" && <ScoreBars c={x.critique} />}
      {x.status === "needs_work" && (failed.length > 0 || weak.length > 0) && (
        <div className="pill pill-warn" style={{ whiteSpace: "normal", borderRadius: 6 }}>
          {failed.length ? `Fails gate: ${failed.map((g) => g.gate).join(", ")}` : `Weak: ${weak.slice(0, 2).join(", ")}`}
        </div>
      )}
      {busy ? (
        <Thinking label="Critic reviewing" />
      ) : x.status === "drafted" ? (
        <button type="button" className="btn" disabled={disabled} onClick={onCritic}>Run critic</button>
      ) : x.status === "needs_work" ? (
        <button type="button" className="btn" onClick={onOpen}>Refine</button>
      ) : x.status === "ready" ? (
        <button type="button" className="btn btn-primary" onClick={onSend}>Send to Ideas</button>
      ) : x.status === "sent" && x.idea ? (
        <Link href={`/c/${clientId}/ideas/${x.idea.id}`} className="btn-link" style={{ fontSize: 13 }}>
          Open idea · {STAGE_LABEL[x.idea.stage]}
        </Link>
      ) : null}
    </article>
  );
}

function DetailSheet({
  x,
  clientId,
  aiOn,
  lookup,
  onClose,
  onSend,
}: {
  x: PremiseCard;
  clientId: string;
  aiOn: boolean;
  lookup: Record<number, string>;
  onClose: () => void;
  onSend: () => void;
}) {
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const { pending, run } = useRun();
  const go = (label: string, fn: () => ReturnType<typeof critiquePremise> | ReturnType<typeof refinePremise>, ok?: string) => {
    setBusy(label);
    run(fn as () => ReturnType<typeof refinePremise>, () => setBusy(null), ok);
  };
  const c = x.critique;
  const k = x.craft;
  const locked = x.status === "sent";

  const footer = pending ? (
    <Thinking label={busy ?? "Working"} />
  ) : locked ? (
    x.idea && (
      <Link href={`/c/${clientId}/ideas/${x.idea.id}`} className="btn btn-primary btn-block">
        Open idea · {STAGE_LABEL[x.idea.stage]}
      </Link>
    )
  ) : x.status === "rejected" ? (
    <button type="button" className="btn btn-block" onClick={() => go("Restoring", () => setPremiseRejected(x.id, false))}>
      Restore premise
    </button>
  ) : (
    <div className="stack" style={{ gap: 8, width: "100%" }}>
      <div className="row">
        <button type="button" className="btn" style={{ flex: 1 }} disabled={!aiOn} onClick={() => go("Critic reviewing", () => critiquePremise(x.id))}>
          {c ? "Re-run critic" : "Run critic"}
        </button>
        <button type="button" className="btn" style={{ flex: 1 }} disabled={!aiOn} onClick={() => go("Writing beats, script and shotlist", () => craftPremise(x.id), "Draft ready")}>
          {k ? "Redraft script" : "Draft script"}
        </button>
      </div>
      <button type="button" className={`btn btn-block ${x.status === "ready" ? "btn-primary" : ""}`} onClick={onSend}>
        Send to Ideas{x.status !== "ready" ? " anyway" : ""}
      </button>
    </div>
  );

  return (
    <Sheet title={x.title} onClose={onClose} footer={footer} wide>
      <div className="stack">
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5 }}>{x.premise}</p>
        <div className="chips-sm">
          <span className="pill pill-accent">{x.pillar}</span>
          <span className="pill pill-ended">{x.objective}</span>
          <span className="pill pill-ended">{x.mechanism}</span>
          <span className="pill pill-ended">{x.structure}</span>
          <span className="pill pill-ended">{FORMAT_LABEL[x.format]}</span>
        </div>
        <div className="kv"><span className="label">Why this client</span><div>{x.whyClient}</div></div>
        <div className="kv"><span className="label">Audience payoff</span><div>{x.audiencePayoff}</div></div>
        <EvidenceChips codes={x.evidenceCodes} lookup={lookup} />
        <div className="note">
          From strategy v{x.strategyVersion}
          {x.revisions ? ` · revised ${x.revisions} time${x.revisions > 1 ? "s" : ""}` : ""}
        </div>

        {c && (
          <section className="stack" style={{ gap: 8 }}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 16 }}>Critic</h3>
              <span className={`score ${premiseBand(x.score)}`} style={{ fontSize: 16 }}>
                {x.score}/50 · {c.verdict}
              </span>
            </div>
            <p style={{ margin: 0, color: "var(--text-secondary)", lineHeight: 1.5 }}>{c.summary}</p>
            <div className="kv"><span className="label">Weakest element</span><div>{c.weakest}</div></div>
            <div className="chips-sm">
              {c.gates.map((g) => (
                <span key={g.gate} className={`gate ${g.status}`} title={g.note}>
                  {g.status === "pass" ? "✓" : g.status === "fail" ? "✕" : "?"} {g.gate}
                </span>
              ))}
            </div>
            <details>
              <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 13 }}>Scores for all {CRITERIA.length} criteria</summary>
              {c.scores.map((s) => (
                <div key={s.criterion} className="crit-row">
                  <strong>{s.criterion}</strong>
                  <span className={`score ${s.score >= 4 ? "ready" : s.score === 3 ? "refine" : "rework"}`}>{s.score}/5</span>
                  <div className="why">
                    {s.rationale}
                    {s.score < 5 && s.improvement ? ` Improve: ${s.improvement}` : ""}
                  </div>
                </div>
              ))}
            </details>
          </section>
        )}

        {!locked && x.status !== "rejected" && (
          <form
            className="stack"
            style={{ gap: 8 }}
            onSubmit={(e) => {
              e.preventDefault();
              go("Refining the premise", () => refinePremise(x.id, notes), "Premise revised. Run the critic again.");
            }}
          >
            <label className="label" htmlFor="refine-notes">Refine</label>
            <textarea id="refine-notes" className="textarea" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={c ? "Optional notes. The critic's feedback is included automatically." : "What should change?"} />
            <div className="row">
              <button type="submit" className="btn" disabled={pending || !aiOn || (!c && !notes.trim())}>
                Revise premise
              </button>
              <button type="button" className="btn-link" style={{ color: "var(--bad)", marginLeft: "auto" }} disabled={pending} onClick={() => go("Rejecting", () => setPremiseRejected(x.id, true))}>
                Reject
              </button>
            </div>
          </form>
        )}

        {k && (
          <section className="stack" style={{ gap: 10 }}>
            <h3 style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 16 }}>Draft</h3>
            <div className="kv"><span className="label">Hook</span><div>{k.hook}</div></div>
            <div className="kv"><span className="label">Key message</span><div>{k.keyMessage}</div></div>
            {k.cta && <div className="kv"><span className="label">CTA</span><div>{k.cta}</div></div>}
            <div className="kv">
              <span className="label">Beats</span>
              <ol style={{ margin: 0, paddingLeft: 18, lineHeight: 1.5, fontSize: 14 }}>
                {k.beats.map((b, i) => <li key={i}><strong>{b.beat}:</strong> {b.text}</li>)}
              </ol>
            </div>
            <div className="kv"><span className="label">Script ({k.script.split(/\s+/).filter(Boolean).length} words)</span><p className="pre">{k.script}</p></div>
            {k.shotlist.length > 0 && (
              <div className="kv" style={{ overflowX: "auto" }}>
                <span className="label">Shotlist</span>
                <table className="shot-table">
                  <thead><tr><th>Shot</th><th>Type</th><th>VO</th></tr></thead>
                  <tbody>{k.shotlist.map((s, i) => <tr key={i}><td>{s.visual}</td><td>{s.shotType}</td><td>{s.vo}</td></tr>)}</tbody>
                </table>
              </div>
            )}
            {k.caption && <div className="kv"><span className="label">Caption</span><p className="pre">{k.caption}</p></div>}
            {k.evidenceToVerify.length > 0 && (
              <div className="banner warn" style={{ alignItems: "flex-start", flexDirection: "column", gap: 4 }}>
                <strong>Verify before filming</strong>
                <ul style={{ margin: 0, paddingLeft: 18 }}>{k.evidenceToVerify.map((v, i) => <li key={i}>{v}</li>)}</ul>
              </div>
            )}
          </section>
        )}
      </div>
    </Sheet>
  );
}

function SendSheet({ x, clientId, onClose, onBack }: { x: PremiseCard; clientId: string; onClose: () => void; onBack: () => void }) {
  const [format, setFormat] = useState<Format>(toIdeaFormat(x.format));
  const [platforms, setPlatforms] = useState<Platform[]>(DEFAULT_PLATFORMS[x.format]);
  const { pending, run } = useRun();
  const router = useRouter();
  const k = x.craft;
  const toggle = (id: Platform) => setPlatforms((p) => (p.includes(id) ? p.filter((y) => y !== id) : [...p, id]));

  return (
    <Sheet
      title="Send to Ideas"
      onClose={onClose}
      footer={
        <div className="row" style={{ width: "100%" }}>
          <button type="button" className="btn" onClick={onBack} disabled={pending}>Back</button>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1 }}
            disabled={pending || platforms.length === 0}
            onClick={() => run(() => sendPremiseToIdeas(x.id, { format, platforms }), (d) => d && router.push(`/c/${clientId}/ideas/${d.ideaId}`), "Idea created")}
          >
            {pending ? "Creating…" : "Create idea"}
          </button>
        </div>
      }
    >
      <div className="stack">
        <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 14 }}>
          Creates a new idea at the Idea stage. Everything stays editable there.
        </p>
        <div className="card brief-list">
          <div className="brief-item"><span className="label">Title</span><div style={{ fontWeight: 600 }}>{x.title}</div></div>
          <div className="brief-item"><span className="label">Hook</span><div>{k?.hook || <span className="muted">Not drafted yet</span>}</div></div>
          <div className="brief-item"><span className="label">Key message</span><div>{k?.keyMessage || <span className="muted">Not drafted yet</span>}</div></div>
          {k?.cta && <div className="brief-item"><span className="label">CTA</span><div>{k.cta}</div></div>}
          <div className="brief-item">
            <span className="label">Also attached</span>
            <div style={{ fontSize: 14, color: "var(--text-secondary)" }}>
              Premise and rationale{x.score != null ? `, critic score ${x.score}/50` : ""}
              {k ? `, beats, script and a ${k.shotlist.length}-shot shotlist` : ". Draft the script first to bring beats and a shotlist across."}
            </div>
          </div>
        </div>
        <div className="field">
          <span className="label" id="send-format">Format</span>
          <div className="chips wrap" role="group" aria-labelledby="send-format">
            {IDEA_FORMATS.map((f) => (
              <button key={f.id} type="button" className="chip" aria-pressed={format === f.id} onClick={() => setFormat(f.id)}>{f.label}</button>
            ))}
          </div>
        </div>
        <div className="field">
          <span className="label" id="send-platforms">Platforms</span>
          <div className="chips wrap" role="group" aria-labelledby="send-platforms">
            {IDEA_PLATFORMS.map((pl) => (
              <button key={pl} type="button" className="chip" aria-pressed={platforms.includes(pl)} onClick={() => toggle(pl)}>{PLATFORM_LABEL[pl]}</button>
            ))}
          </div>
        </div>
        <div className="banner info">The idea keeps a link back to this premise and its evidence.</div>
      </div>
    </Sheet>
  );
}
