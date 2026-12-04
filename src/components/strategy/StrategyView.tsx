"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  addEvidence,
  approveSection,
  askFollowUp,
  choosePositioning,
  deleteEvidence,
  generateAudience,
  generatePillars,
  generatePositioning,
  reopenSection,
  saveAnswer,
  saveFollowUp,
  updateEvidence,
} from "@/app/strategy-actions";
import {
  CONFIDENCES,
  EVIDENCE_CLASSES,
  EVIDENCE_LABEL,
  MIN_ANSWERS,
  QUESTIONS,
  SECTIONS,
  VALIDATIONS,
  type Answers,
  type Audience,
  type EvidenceClass,
  type Pillars,
  type Positioning,
  type SectionId,
} from "@/lib/mcif";
import { fmtDay } from "@/lib/dates";
import { EvidenceChips, StrategyHeader, Thinking, useRun } from "./common";

export type EvidenceItem = {
  id: string;
  code: number;
  statement: string;
  classification: EvidenceClass;
  source: string | null;
  confidence: (typeof CONFIDENCES)[number];
  validation: (typeof VALIDATIONS)[number];
  questionId: number | null;
};

export type StrategyData = {
  version: number;
  answers: Answers;
  audience: Audience | null;
  audienceApprovedAt: Date | null;
  positioning: Positioning | null;
  positioningChoice: number | null;
  positioningApprovedAt: Date | null;
  pillars: Pillars | null;
  pillarsApprovedAt: Date | null;
};

type Props = {
  clientId: string;
  clientName: string;
  section: SectionId;
  strategy: StrategyData;
  evidence: EvidenceItem[];
  progress: boolean[];
  versions: { version: number; label: string; createdAt: Date; by: string | null }[];
  aiOn: boolean;
};

export function StrategyView(p: Props) {
  const { strategy: s } = p;
  const answered = QUESTIONS.filter((q) => p.strategy.answers[q.id]?.text?.trim()).length;
  const lookup = useMemo(() => Object.fromEntries(p.evidence.map((e) => [e.code, e.statement])), [p.evidence]);

  const status: Record<SectionId, { text: string; tone: "" | "ok" | "todo" }> = {
    discovery: { text: `${answered}/15`, tone: answered >= 10 ? "ok" : "todo" },
    evidence: { text: String(p.evidence.length), tone: "" },
    audience: s.audienceApprovedAt ? { text: "Approved", tone: "ok" } : answered >= MIN_ANSWERS ? { text: s.audience ? "Review" : "Ready", tone: "todo" } : { text: "Locked", tone: "" },
    positioning: s.positioningApprovedAt ? { text: "Approved", tone: "ok" } : s.audienceApprovedAt ? { text: s.positioning ? "Needs pick" : "Ready", tone: "todo" } : { text: "Locked", tone: "" },
    pillars: s.pillarsApprovedAt ? { text: "Approved", tone: "ok" } : s.positioningApprovedAt ? { text: s.pillars ? "Review" : "Ready", tone: "todo" } : { text: "Locked", tone: "" },
  };
  const base = `/c/${p.clientId}/strategy`;

  return (
    <>
      <StrategyHeader clientId={p.clientId} clientName={p.clientName} view="brain" progress={p.progress} aiOn={p.aiOn} />
      <div className="content">
        <div className="strat">
          <aside>
            <nav className="sec-nav" aria-label="Strategy sections">
              {SECTIONS.map((x) => (
                <Link key={x.id} href={`${base}?s=${x.id}`} aria-current={p.section === x.id ? "page" : undefined} scroll={false}>
                  {x.label} <span className={`st ${status[x.id].tone}`}>{status[x.id].text}</span>
                </Link>
              ))}
            </nav>
            <div className="card sec-help">
              Each section unlocks once the one above is approved. Every approval saves a version
              {s.version ? ` (now v${s.version})` : ""}. Approved pillars unlock the{" "}
              <Link href={`${base}/premises`} style={{ color: "var(--accent)", fontWeight: 600 }}>
                premise board
              </Link>
              .
            </div>
            {p.versions.length > 0 && (
              <details className="card sec-help" style={{ marginTop: 8 }}>
                <summary style={{ cursor: "pointer", fontWeight: 600 }}>Version history</summary>
                <ul style={{ margin: "8px 0 0", paddingLeft: 16 }}>
                  {p.versions.map((v) => (
                    <li key={v.version}>
                      v{v.version} · {v.label} · {fmtDay(v.createdAt)}
                      {v.by ? ` · ${v.by}` : ""}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </aside>
          <div className="stack">
            {p.section === "discovery" && <Discovery clientId={p.clientId} answers={s.answers} />}
            {p.section === "evidence" && <EvidenceBank clientId={p.clientId} evidence={p.evidence} />}
            {p.section === "audience" && <AudienceSection {...p} answered={answered} lookup={lookup} />}
            {p.section === "positioning" && <PositioningSection {...p} lookup={lookup} />}
            {p.section === "pillars" && <PillarsSection {...p} />}
          </div>
        </div>
      </div>
    </>
  );
}

// ==========================================================================
// Discovery: one question at a time (works the same on phone and desktop)
// ==========================================================================

function Discovery({ clientId, answers }: { clientId: string; answers: Answers }) {
  const firstOpen = QUESTIONS.find((q) => !answers[q.id]?.text?.trim())?.id ?? 1;
  const [qid, setQid] = useState<number>(firstOpen);
  const q = QUESTIONS.find((x) => x.id === qid)!;
  const saved = answers[qid];
  const [text, setText] = useState(saved?.text ?? "");
  const [cls, setCls] = useState<EvidenceClass | undefined>(saved?.cls);
  const { pending, run } = useRun();
  const ask = useRun();
  const answered = QUESTIONS.filter((x) => answers[x.id]?.text?.trim()).length;

  useEffect(() => {
    setText(answers[qid]?.text ?? "");
    setCls(answers[qid]?.cls);
    // Only reset the draft when moving to another question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qid]);

  const dirty = text.trim() !== (saved?.text ?? "").trim() || cls !== saved?.cls;
  const go = (n: number) => setQid(Math.min(15, Math.max(1, n)));
  const save = (next: boolean) =>
    run(() => saveAnswer(clientId, qid, text, cls ?? (text.trim() ? "reported" : undefined)), () => next && go(qid + 1));

  return (
    <>
      <div className="sec-head">
        <div>
          <h2>Discovery interview</h2>
          <p>15 core questions. Capture answers in the client&apos;s own words and tag how we know it. Skip what doesn&apos;t apply.</p>
        </div>
      </div>
      <div className="q-grid">
        <div className="card q-card">
          <div className="q-meta">
            <span>
              Question {qid} of 15 · {q.key}
            </span>
            <span>{answered} answered</span>
          </div>
          <div className="q-progress" aria-hidden="true">
            <div style={{ width: `${(answered / 15) * 100}%` }} />
          </div>
          <h3 className="q-title" id="q-title">
            {q.q}
          </h3>
          <div className="field">
            <label className="label" htmlFor="q-answer">
              Answer
            </label>
            <textarea
              id="q-answer"
              className="textarea"
              rows={5}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Type or paste what the client said"
            />
          </div>
          <div className="field">
            <span className="label" id="cls-label">
              How do we know this?
            </span>
            <div className="cls-grid" role="group" aria-labelledby="cls-label">
              {EVIDENCE_CLASSES.map((c) => (
                <button key={c} type="button" className="chip" aria-pressed={cls === c} onClick={() => setCls(c)}>
                  {EVIDENCE_LABEL[c]}
                </button>
              ))}
            </div>
            <span className="note">Observed: we saw it. Reported: the client told us. Inferred: our reading.</span>
          </div>

          {(saved?.followUps ?? []).map((f, i) => (
            <FollowUp key={`${qid}-${i}-${f.q}`} clientId={clientId} qid={qid} idx={i} q={f.q} a={f.a} />
          ))}
          {saved?.text?.trim() && !dirty && (
            <div className="row">
              {ask.pending ? (
                <Thinking label="Looking for a follow-up" />
              ) : (
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    ask.run(
                      () => askFollowUp(clientId, qid),
                      () => {},
                    )
                  }
                >
                  Ask Claude for a follow-up
                </button>
              )}
            </div>
          )}

          <div className="q-foot">
            <button type="button" className="btn" disabled={qid === 1 || pending} onClick={() => (dirty ? save(false) : null, go(qid - 1))}>
              Previous
            </button>
            {dirty ? (
              <button type="button" className="btn btn-primary" disabled={pending} onClick={() => save(qid < 15)}>
                {pending ? "Saving…" : qid < 15 ? "Save and next" : "Save"}
              </button>
            ) : (
              <button type="button" className="btn btn-primary" disabled={qid === 15} onClick={() => go(qid + 1)}>
                {saved?.text?.trim() ? "Next question" : "Skip"}
              </button>
            )}
          </div>
        </div>
        <div className="card q-list" role="list" aria-label="All questions">
          {QUESTIONS.map((x) => (
            <button key={x.id} type="button" role="listitem" aria-current={x.id === qid} onClick={() => go(x.id)}>
              <span className={`q-dot ${answers[x.id]?.text?.trim() ? "done" : ""}`}>{answers[x.id]?.text?.trim() ? "✓" : ""}</span>
              {x.id}. {x.key}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function FollowUp({ clientId, qid, idx, q, a }: { clientId: string; qid: number; idx: number; q: string; a: string }) {
  const [val, setVal] = useState(a);
  const [editing, setEditing] = useState(!a);
  const { pending, run } = useRun();
  return (
    <div className="follow">
      <span className="label">Follow-up</span>
      <div style={{ lineHeight: 1.45 }}>{q}</div>
      {editing ? (
        <>
          <label className="sr-only" htmlFor={`fu-${qid}-${idx}`}>
            Answer to follow-up
          </label>
          <textarea id={`fu-${qid}-${idx}`} className="textarea" rows={3} value={val} onChange={(e) => setVal(e.target.value)} />
          <div className="row">
            <button type="button" className="btn" disabled={pending || !val.trim()} onClick={() => run(() => saveFollowUp(clientId, qid, idx, val), () => setEditing(false))}>
              Save answer
            </button>
            <button type="button" className="btn ghost" disabled={pending} onClick={() => run(() => saveFollowUp(clientId, qid, idx, null))}>
              Skip it
            </button>
          </div>
        </>
      ) : (
        <button type="button" className="editable" style={{ color: "#fff" }} onClick={() => setEditing(true)}>
          {a}
        </button>
      )}
    </div>
  );
}

// ==========================================================================
// Evidence bank
// ==========================================================================

function EvidenceBank({ clientId, evidence }: { clientId: string; evidence: EvidenceItem[] }) {
  const [statement, setStatement] = useState("");
  const [classification, setCls] = useState<EvidenceClass>("observed");
  const [confidence, setConf] = useState<(typeof CONFIDENCES)[number]>("medium");
  const [source, setSource] = useState("");
  const { pending, run } = useRun();
  const edit = useRun();

  return (
    <>
      <div className="sec-head">
        <div>
          <h2>Evidence bank</h2>
          <p>
            Every discovery answer lands here automatically. Add reviews, comments, results or observations too. Claude cites these by code and
            never invents evidence.
          </p>
        </div>
      </div>
      <form
        className="card card-pad stack"
        onSubmit={(e) => {
          e.preventDefault();
          run(
            () => addEvidence(clientId, { statement, classification, confidence, source }),
            () => {
              setStatement("");
              setSource("");
            },
            "Evidence added",
          );
        }}
      >
        <div className="field">
          <label className="label" htmlFor="ev-statement">
            New evidence
          </label>
          <textarea id="ev-statement" className="textarea" rows={2} value={statement} onChange={(e) => setStatement(e.target.value)} placeholder="e.g. 12 of the last 20 Google reviews mention the free consultation" />
        </div>
        <div className="row">
          <label className="sr-only" htmlFor="ev-cls">Classification</label>
          <select id="ev-cls" className="mini-select" value={classification} onChange={(e) => setCls(e.target.value as EvidenceClass)}>
            {EVIDENCE_CLASSES.map((c) => (
              <option key={c} value={c}>{EVIDENCE_LABEL[c]}</option>
            ))}
          </select>
          <label className="sr-only" htmlFor="ev-conf">Confidence</label>
          <select id="ev-conf" className="mini-select" value={confidence} onChange={(e) => setConf(e.target.value as typeof confidence)}>
            {CONFIDENCES.map((c) => (
              <option key={c} value={c}>{c} confidence</option>
            ))}
          </select>
          <label className="sr-only" htmlFor="ev-source">Source</label>
          <input id="ev-source" className="input" style={{ flex: "1 1 180px", minHeight: 36 }} value={source} onChange={(e) => setSource(e.target.value)} placeholder="Source (link, doc, date)" />
          <button type="submit" className="btn btn-primary" disabled={pending || !statement.trim()}>
            Add
          </button>
        </div>
      </form>
      <div className="card ev-list">
        {evidence.length === 0 && <div className="empty" style={{ padding: 20 }}>No evidence yet. Answer discovery questions or add some above.</div>}
        {evidence.map((e) => (
          <div key={e.id} className="ev-row">
            <span className="ev-code">E{e.code}</span>
            <div className="ev-text">{e.statement}</div>
            <div className="ev-meta">
              <select aria-label={`Classification for E${e.code}`} className={`mini-select cls-${e.classification}`} value={e.classification} disabled={edit.pending} onChange={(x) => edit.run(() => updateEvidence(e.id, "classification", x.target.value))}>
                {EVIDENCE_CLASSES.map((c) => (
                  <option key={c} value={c}>{EVIDENCE_LABEL[c]}</option>
                ))}
              </select>
              <select aria-label={`Confidence for E${e.code}`} className="mini-select" value={e.confidence} disabled={edit.pending} onChange={(x) => edit.run(() => updateEvidence(e.id, "confidence", x.target.value))}>
                {CONFIDENCES.map((c) => (
                  <option key={c} value={c}>{c} confidence</option>
                ))}
              </select>
              <select aria-label={`Validation for E${e.code}`} className="mini-select" value={e.validation} disabled={edit.pending} onChange={(x) => edit.run(() => updateEvidence(e.id, "validation", x.target.value))}>
                {VALIDATIONS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              {e.source && <span>{e.source}</span>}
              {!e.questionId && (
                <button type="button" className="btn-link btn-danger" style={{ marginLeft: "auto", color: "var(--bad)" }} disabled={edit.pending} onClick={() => edit.run(() => deleteEvidence(e.id))}>
                  Remove
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

// ==========================================================================
// Generated sections
// ==========================================================================

function GenerateBar({
  has,
  locked,
  lockedText,
  onGenerate,
  label,
  aiOn,
}: {
  has: boolean;
  locked: boolean;
  lockedText: string;
  onGenerate: (notes: string) => void;
  label: string;
  aiOn: boolean;
}) {
  const [notes, setNotes] = useState("");
  if (locked) return <div className="banner info">{lockedText}</div>;
  return (
    <form
      className="card gen-bar"
      onSubmit={(e) => {
        e.preventDefault();
        onGenerate(notes);
      }}
    >
      {has && (
        <>
          <label htmlFor={`refine-${label}`} className="label" style={{ fontSize: 11 }}>
            Refine
          </label>
          <input id={`refine-${label}`} className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional direction, e.g. lean into the café partnerships" />
        </>
      )}
      <button type="submit" className={`btn ${has ? "" : "btn-primary"}`} disabled={!aiOn}>
        {has ? "Regenerate" : `Generate ${label}`}
      </button>
    </form>
  );
}

/** Wraps a generate action so the section can show progress while it runs. */
function useGenerate(fn: (notes: string) => Promise<{ ok: boolean; error?: string }>) {
  const { pending, run } = useRun();
  return { pending, go: (notes: string) => run(() => fn(notes) as ReturnType<typeof generateAudience>) };
}

function Approved({ clientId, section, at }: { clientId: string; section: string; at: Date }) {
  const { pending, run } = useRun();
  return (
    <div className="banner ok">
      Approved {fmtDay(at)}. Later sections build on this.
      <button type="button" className="btn" disabled={pending} onClick={() => run(() => reopenSection(clientId, section))}>
        Reopen
      </button>
    </div>
  );
}

function ApproveButton({ clientId, section, choice, label }: { clientId: string; section: string; choice?: number; label: string }) {
  const { pending, run } = useRun();
  return (
    <button type="button" className="btn btn-primary" disabled={pending} onClick={() => run(() => approveSection(clientId, section, choice), undefined, "Approved and saved as a new version")}>
      {pending ? "Approving…" : label}
    </button>
  );
}

function AudienceSection(p: Props & { answered: number; lookup: Record<number, string> }) {
  const a = p.strategy.audience;
  const gen = useGenerate((n) => generateAudience(p.clientId, n));
  return (
    <>
      <div className="sec-head">
        <div>
          <h2>Audience and consumer insight</h2>
          <p>Segments, the situations that make people think of the category, and what we know versus what we&apos;re guessing.</p>
        </div>
        {a && !p.strategy.audienceApprovedAt && <ApproveButton clientId={p.clientId} section="audience" label="Approve audience" />}
      </div>
      {p.strategy.audienceApprovedAt && <Approved clientId={p.clientId} section="audience" at={p.strategy.audienceApprovedAt} />}
      {!p.strategy.audienceApprovedAt &&
        (gen.pending ? (
          <div className="card gen-bar"><Thinking label="Building the audience picture" /></div>
        ) : (
          <GenerateBar aiOn={p.aiOn} label="audience" has={!!a} locked={p.answered < MIN_ANSWERS} lockedText={`Answer at least ${MIN_ANSWERS} discovery questions to unlock this (${p.answered} so far).`} onGenerate={gen.go} />
        ))}
      {a && (
        <>
          <div className="card gen-card"><p style={{ color: "var(--text-primary)" }}>{a.summary}</p></div>
          <div className="alt-grid">
            {a.segments.map((s) => (
              <article key={s.name} className="card gen-card">
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <h3>{s.name}</h3>
                  <span className={`pill ${s.priority === "primary" ? "pill-accent" : "pill-ended"}`}>{s.priority}</span>
                </div>
                <p>{s.description}</p>
                <div className="kv"><span className="label">Needs</span><div>{s.needs}</div></div>
                <div className="kv"><span className="label">Tensions</span><div>{s.tensions}</div></div>
                <div className="kv"><span className="label">Their language</span><div>{s.language}</div></div>
                <EvidenceChips codes={s.evidenceCodes} lookup={p.lookup} />
              </article>
            ))}
          </div>
          <div className="alt-grid">
            <article className="card gen-card">
              <h3>Category entry points</h3>
              <ul>{a.entryPoints.map((e, i) => <li key={i}>{e.situation} <span className="muted">({e.segment})</span></li>)}</ul>
            </article>
            <article className="card gen-card">
              <h3>Insights</h3>
              <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                {a.insights.map((x, i) => (
                  <li key={i} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <span>{x.statement}</span>
                    <div className="chips-sm">
                      <span className={`ev-chip cls-${x.classification}`}>{EVIDENCE_LABEL[x.classification]}</span>
                      {x.evidenceCodes.map((c) => <span key={c} className="ev-chip" title={p.lookup[c]}>E{c}</span>)}
                    </div>
                  </li>
                ))}
              </ul>
            </article>
          </div>
          {a.gaps.length > 0 && (
            <article className="card gen-card">
              <h3>Gaps to validate with the client</h3>
              <ul>{a.gaps.map((g, i) => <li key={i}>{g}</li>)}</ul>
            </article>
          )}
        </>
      )}
    </>
  );
}

function PositioningSection(p: Props & { lookup: Record<number, string> }) {
  const pos = p.strategy.positioning;
  const approved = p.strategy.positioningApprovedAt;
  const gen = useGenerate((n) => generatePositioning(p.clientId, n));
  const pick = useRun();
  const chosen = p.strategy.positioningChoice ?? pos?.recommended ?? 0;
  return (
    <>
      <div className="sec-head">
        <div>
          <h2>Positioning: pick a direction</h2>
          <p>Alternatives built from the approved audience and the evidence. Each one says what it gives up.</p>
        </div>
      </div>
      {approved && <Approved clientId={p.clientId} section="positioning" at={approved} />}
      {!approved &&
        (gen.pending ? (
          <div className="card gen-bar"><Thinking label="Exploring positioning territories" /></div>
        ) : (
          <GenerateBar aiOn={p.aiOn} label="positioning" has={!!pos} locked={!p.strategy.audienceApprovedAt} lockedText="Approve the audience to unlock positioning." onGenerate={gen.go} />
        ))}
      {pos && (
        <>
          <div className="alt-grid">
            {pos.alternatives.map((alt, i) => {
              if (approved && i !== chosen) return null;
              return (
                <article key={i} className="card gen-card" data-chosen={i === chosen}>
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <span className="label" style={{ color: i === chosen ? "var(--accent)" : undefined }}>
                      Alternative {i + 1}
                      {i === pos.recommended ? " · recommended" : ""}
                    </span>
                    <span className={`pill ${alt.confidence === "high" ? "pill-live" : alt.confidence === "medium" ? "pill-paused" : "pill-missed"}`}>
                      {alt.confidence} confidence
                    </span>
                  </div>
                  <h3>{alt.name}</h3>
                  <p style={{ color: "var(--text-primary)" }}>{alt.statement}</p>
                  <div className="kv"><span className="label">Essence</span><div>{alt.essence}</div></div>
                  <div className="kv"><span className="label">Editorial promise</span><div>{alt.editorialPromise}</div></div>
                  <div className="kv"><span className="label">Functional · emotional value</span><div>{alt.functionalValue} · {alt.emotionalValue}</div></div>
                  <div className="kv"><span className="label">Personality filter</span><div>{alt.personalityFilter}</div></div>
                  <div className="kv"><span className="label">Wins</span><ul>{alt.gains.map((x, j) => <li key={j}>{x}</li>)}</ul></div>
                  <div className="kv"><span className="label">Gives up</span><ul>{alt.givesUp.map((x, j) => <li key={j}>{x}</li>)}</ul></div>
                  {alt.risks.length > 0 && <div className="kv"><span className="label">Risks</span><ul>{alt.risks.map((x, j) => <li key={j}>{x}</li>)}</ul></div>}
                  {alt.boundaries.length > 0 && <div className="kv"><span className="label">Avoid becoming</span><ul>{alt.boundaries.map((x, j) => <li key={j}>{x}</li>)}</ul></div>}
                  {alt.distinctiveAssets.length > 0 && <div className="kv"><span className="label">Distinctive assets</span><div>{alt.distinctiveAssets.join(" · ")}</div></div>}
                  <EvidenceChips codes={alt.evidenceCodes} lookup={p.lookup} />
                  {!approved &&
                    (i === chosen ? (
                      <ApproveButton clientId={p.clientId} section="positioning" choice={i} label="Approve this direction" />
                    ) : (
                      <button type="button" className="btn" disabled={pick.pending} onClick={() => pick.run(() => choosePositioning(p.clientId, i))}>
                        Choose this instead
                      </button>
                    ))}
                </article>
              );
            })}
          </div>
          {!approved && (
            <article className="card gen-card">
              <h3>Why Claude recommends alternative {pos.recommended + 1}</h3>
              <p>{pos.reasoning}</p>
              <div className="kv"><span className="label">Strongest counterargument</span><div>{pos.counterargument}</div></div>
            </article>
          )}
        </>
      )}
    </>
  );
}

function PillarsSection(p: Props) {
  const pl = p.strategy.pillars;
  const approved = p.strategy.pillarsApprovedAt;
  const gen = useGenerate((n) => generatePillars(p.clientId, n));
  return (
    <>
      <div className="sec-head">
        <div>
          <h2>Pillars, objectives and voice</h2>
          <p>What the client talks about, what each piece should do for the audience, and how it should sound.</p>
        </div>
        {pl && !approved && <ApproveButton clientId={p.clientId} section="pillars" label="Approve pillars" />}
      </div>
      {approved && (
        <>
          <Approved clientId={p.clientId} section="pillars" at={approved} />
          <Link href={`/c/${p.clientId}/strategy/premises`} className="btn btn-primary" style={{ alignSelf: "flex-start" }}>
            Go to the premise board
          </Link>
        </>
      )}
      {!approved &&
        (gen.pending ? (
          <div className="card gen-bar"><Thinking label="Architecting pillars" /></div>
        ) : (
          <GenerateBar aiOn={p.aiOn} label="pillars" has={!!pl} locked={!p.strategy.positioningApprovedAt} lockedText="Approve a positioning to unlock pillars." onGenerate={gen.go} />
        ))}
      {pl && (
        <>
          <div className="alt-grid">
            {pl.pillars.map((x) => (
              <article key={x.name} className="card gen-card">
                <span className="label">{x.territory} · {x.primaryObjective}</span>
                <h3>{x.name}</h3>
                <p>{x.description}</p>
                <div className="kv"><span className="label">Entry points</span><div>{x.entryPoints.join(" · ")}</div></div>
                <div className="kv"><span className="label">Example topics</span><ul>{x.exampleTopics.map((t, i) => <li key={i}>{t}</li>)}</ul></div>
              </article>
            ))}
          </div>
          <div className="alt-grid">
            <article className="card gen-card">
              <h3>Objective mix</h3>
              <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                {pl.objectiveMix.map((o) => (
                  <li key={o.objective}>
                    <strong style={{ textTransform: "capitalize" }}>{o.objective}</strong>{" "}
                    <span className={`pill ${o.emphasis === "high" ? "pill-accent" : "pill-ended"}`}>{o.emphasis}</span>
                    <div className="muted" style={{ fontSize: 13 }}>{o.why}</div>
                  </li>
                ))}
              </ul>
            </article>
            <article className="card gen-card">
              <h3>Franchise ideas</h3>
              <ul style={{ listStyle: "none", padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
                {pl.franchises.map((f) => (
                  <li key={f.name}>
                    <strong>{f.name}</strong>
                    <div style={{ fontSize: 13 }}>{f.premise}</div>
                    <div className="muted" style={{ fontSize: 13 }}>{f.mechanic}</div>
                  </li>
                ))}
              </ul>
            </article>
            <article className="card gen-card">
              <h3>Voice</h3>
              <div className="kv"><span className="label">Do</span><ul>{pl.voice.do.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
              <div className="kv"><span className="label">Don&apos;t</span><ul>{pl.voice.dont.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
            </article>
          </div>
        </>
      )}
    </>
  );
}
