"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  addPillarItem,
  approveSection,
  generatePillars,
  regeneratePillarItem,
  restorePillarItem,
  reviewPillarItem,
  setFunLevel,
} from "@/app/strategy-actions";
import { FUN_LEVELS, pendingReview, platformName, type FranchiseItem, type PillarItem, type PillarKind, type Pillars } from "@/lib/mcif";
import { Icon } from "../Icon";
import { Thinking, useRun } from "./common";
import { Approved } from "./StrategyView";
import { PlatformGlyph } from "./PlatformsSection";

type Tab = "pillars" | "franchises" | "mix" | "voice";

/** First sentence as the lead, the rest as detail. */
function splitLead(text: string): [string, string] {
  const m = text.match(/^(.+?[.!?])\s+(?=[A-Z0-9"'‘“(])/);
  return m ? [m[1], text.slice(m[0].length)] : [text, ""];
}

const EMPHASIS = { high: 3, medium: 2, low: 1 } as const;

export function PillarsSection({
  clientId,
  pillars: pl,
  approvedAt,
  locked,
  aiOn,
  funLevel,
  lockedReason,
  platforms,
}: {
  clientId: string;
  pillars: Pillars | null;
  approvedAt: Date | null;
  locked: boolean;
  aiOn: boolean;
  funLevel: number;
  lockedReason: "positioning" | "platforms";
  platforms: string[];
}) {
  const [tab, setTab] = useState<Tab>("pillars");
  useEffect(() => {
    try {
      const t = localStorage.getItem("cl.pillars.tab") as Tab | null;
      if (t && ["pillars", "franchises", "mix", "voice"].includes(t)) setTab(t);
    } catch {}
  }, []);
  const pick = (t: Tab) => {
    setTab(t);
    try {
      localStorage.setItem("cl.pillars.tab", t);
    } catch {}
  };
  const regen = useRun();
  const editable = !approvedAt && aiOn;

  const pillarList = pl ? pl.pillars.map((x, i) => ({ x, i })).filter(({ x }) => !approvedAt || x.status !== "drop") : [];
  const franchiseList = pl ? pl.franchises.map((x, i) => ({ x, i })).filter(({ x }) => !approvedAt || x.status !== "drop") : [];

  return (
    <>
      <div className="sec-head">
        <div>
          <h2>Pillars, objectives and voice</h2>
          <p>What the client talks about, what each piece should do for the audience, and how it should sound.</p>
        </div>
      </div>

      {approvedAt && (
        <>
          <Approved clientId={clientId} section="pillars" at={approvedAt} />
          <Link href={`/c/${clientId}/strategy/premises`} className="btn btn-primary" style={{ alignSelf: "flex-start" }}>
            Go to the premise board
          </Link>
        </>
      )}

      {!locked && <FunDial clientId={clientId} level={funLevel} approved={!!approvedAt} />}

      {locked && !pl && (
        lockedReason === "positioning" ? (
          <div className="banner info">Approve a positioning to unlock pillars.</div>
        ) : (
          <div className="banner info">
            Choose the platforms first, so pillars are shaped for them.{" "}
            <Link href={`/c/${clientId}/strategy?s=platforms`} scroll={false} style={{ fontWeight: 600, color: "inherit" }}>Choose platforms</Link>
          </div>
        )
      )}
      {platforms.length > 0 && (
        <div className="pl-plats">
          <span>Planned for</span>
          {platforms.map((id) => (
            <span key={id} className="pl-plat"><PlatformGlyph id={id} size={14} />{platformName(id)}</span>
          ))}
          {!approvedAt && <Link href={`/c/${clientId}/strategy?s=platforms`} scroll={false}>Change</Link>}
        </div>
      )}
      {!locked && !pl && !approvedAt && (
        regen.pending ? (
          <div className="card gen-bar"><Thinking label="Architecting pillars" /></div>
        ) : (
          <button type="button" className="btn btn-primary" style={{ alignSelf: "flex-start" }} disabled={!aiOn} onClick={() => regen.run(() => generatePillars(clientId))}>
            Generate pillars
          </button>
        )
      )}

      {pl && !approvedAt && <ReviewBar clientId={clientId} pl={pl} aiOn={aiOn} regen={regen} />}

      {pl && (
        <>
          <div className="seg pl-tabs" role="tablist" aria-label="Strategy parts">
            {(
              [
                ["pillars", `Pillars`, pillarList.length],
                ["franchises", "Series ideas", franchiseList.length],
                ["mix", "Objective mix", null],
                ["voice", "Voice", null],
              ] as const
            ).map(([id, label, n]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => pick(id)}>
                {label}
                {n != null && <span className="count">{n}</span>}
              </button>
            ))}
          </div>

          <div className="pl-body" role="tabpanel">
            {tab === "pillars" && (
              <>
                <p className="pl-intro">
                  {approvedAt
                    ? "The pillars the team kept. Premises are generated across these."
                    : "Subject areas the client owns. Keep the ones that fit, drop the rest, and leave feedback on any you want reworked."}
                </p>
                {pillarList.map(({ x, i }) => (
                  <ItemCard key={`${i}-${x.name}`} clientId={clientId} kind="pillar" index={i} item={x} editable={editable} readOnly={!!approvedAt} />
                ))}
                {editable && <AddItem clientId={clientId} kind="pillar" />}
              </>
            )}
            {tab === "franchises" && (
              <>
                <p className="pl-intro">
                  Recurring shows with a fixed opening or format, so followers recognise them and come back for the next episode. They sit across pillars rather than replacing them.
                </p>
                {franchiseList.length === 0 && <p className="note">No series ideas yet.</p>}
                {franchiseList.map(({ x, i }) => (
                  <ItemCard key={`${i}-${x.name}`} clientId={clientId} kind="franchise" index={i} item={x} editable={editable} readOnly={!!approvedAt} />
                ))}
                {editable && <AddItem clientId={clientId} kind="franchise" />}
              </>
            )}
            {tab === "mix" && <ObjectiveMix mix={pl.objectiveMix} />}
            {tab === "voice" && <Voice voice={pl.voice} />}
          </div>
        </>
      )}
    </>
  );
}

function ReviewBar({ clientId, pl, aiOn, regen }: { clientId: string; pl: Pillars; aiOn: boolean; regen: ReturnType<typeof useRun> }) {
  const left = pendingReview(pl);
  const dropped = pl.pillars.filter((x) => x.status === "drop").length;
  const approve = useRun();
  const [notes, setNotes] = useState("");
  const toDecide = left.pillars + left.franchises;
  const undecided = [left.pillars && `${left.pillars} undecided pillar${left.pillars === 1 ? "" : "s"}`, left.franchises && `${left.franchises} undecided series idea${left.franchises === 1 ? "" : "s"}`].filter(Boolean).join(" and ");
  const blocker = !left.kept ? "Keep at least one pillar" : null;
  const someKept = left.kept > 0 || pl.franchises.some((x) => x.status === "keep");

  return (
    <div className="card pl-review">
      <div className="pl-review-top">
        <div className="pl-tally" aria-live="polite">
          <span><b>{left.kept}</b> kept</span>
          <span><b>{dropped}</b> dropped</span>
          <span className={left.pillars ? "todo" : ""}><b>{left.pillars}</b> to decide</span>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!!blocker || approve.pending}
          title={blocker ?? undefined}
          onClick={() => approve.run(() => approveSection(clientId, "pillars"), undefined, "Approved and saved as a new version")}
        >
          {approve.pending ? "Approving…" : `Approve ${left.kept || ""} kept pillar${left.kept === 1 ? "" : "s"}`.replace("  ", " ")}
        </button>
      </div>
      {blocker ? (
        <p className="note pl-blocker">{blocker}. Dropped items won&apos;t carry into premises.</p>
      ) : toDecide ? (
        <p className="note pl-blocker">Approving drops the {undecided}. Only what you kept carries into premises.</p>
      ) : null}
      {regen.pending ? (
        <Thinking label={someKept ? "Reworking everything you haven't kept" : "Architecting pillars"} />
      ) : (
        <form
          className="pl-regen"
          onSubmit={(e) => {
            e.preventDefault();
            regen.run(() => generatePillars(clientId, notes), () => setNotes(""));
          }}
        >
          <label className="sr-only" htmlFor="pl-notes">Direction for the next pass</label>
          <input id="pl-notes" className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional direction, e.g. lean into the café partnerships" />
          <button type="submit" className="btn" disabled={!aiOn}>
            {someKept ? "Regenerate the rest" : "Regenerate all"}
          </button>
        </form>
      )}
    </div>
  );
}

function ItemCard({
  clientId,
  kind,
  index,
  item,
  editable,
  readOnly,
}: {
  clientId: string;
  kind: PillarKind;
  index: number;
  item: PillarItem | FranchiseItem;
  editable: boolean;
  readOnly: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState(item.feedback ?? "");
  const review = useRun();
  const rework = useRun();
  const isPillar = "territory" in item;
  const body = isPillar ? item.description : item.premise;
  const [lead, rest] = splitLead(body);
  const status = item.status ?? null;
  const set = (patch: Parameters<typeof reviewPillarItem>[3]) => review.run(() => reviewPillarItem(clientId, kind, index, patch));
  const noun = kind === "pillar" ? "pillar" : "series idea";

  if (status === "drop" && !readOnly) {
    return (
      <article className="card pl-card dropped">
        <div className="pl-dropped-row">
          <span className="pl-name-sm">{item.name}</span>
          <span className="note">Dropped</span>
          <button type="button" className="btn-link" disabled={review.pending} onClick={() => set({ status: null })}>
            Undo
          </button>
        </div>
      </article>
    );
  }

  return (
    <article className={`card pl-card${status === "keep" && !readOnly ? " kept" : ""}${rework.pending ? " busy" : ""}`} aria-busy={rework.pending}>
      <header className="pl-card-head">
        <div className="pl-chips">
          {isPillar ? (
            <>
              <span className="pl-chip">{item.territory}</span>
              <span className="pl-chip">Builds {item.primaryObjective.toLowerCase()}</span>
            </>
          ) : (
            <span className="pl-chip">Series</span>
          )}
        </div>
        {!readOnly && (
          <div className="pl-decide" role="group" aria-label={`Decision on ${item.name}`}>
            <button type="button" className="pl-keep" aria-pressed={status === "keep"} disabled={review.pending} onClick={() => set({ status: status === "keep" ? null : "keep" })}>
              <Icon name="check" size={14} /> {status === "keep" ? "Kept" : "Keep"}
            </button>
            <button type="button" className="pl-drop" aria-pressed={false} disabled={review.pending} onClick={() => set({ status: "drop" })}>
              Drop
            </button>
          </div>
        )}
      </header>

      <h3 className="pl-name">{item.name}</h3>
      <p className="pl-lead">{lead}</p>

      <div className="pl-detail" data-open={open}>
          {open && (
            <div className="pl-detail-inner">
              {rest && <p className="pl-rest">{rest}</p>}
              {isPillar ? (
                <>
                  {(item.platformAngles?.length ?? 0) > 0 && (
                    <section>
                      <h4>On each platform</h4>
                      <ul className="pl-angles">
                        {item.platformAngles.map((a, i) => (
                          <li key={i}><b>{a.platform}</b> {a.angle}</li>
                        ))}
                      </ul>
                    </section>
                  )}
                  <section>
                    <h4>When people need this</h4>
                    <ul className="pl-list">{item.entryPoints.map((t, i) => <li key={i}>{t}</li>)}</ul>
                  </section>
                  <section>
                    <h4>Example topics</h4>
                    <ol className="pl-list topics">{item.exampleTopics.map((t, i) => <li key={i}>{t}</li>)}</ol>
                  </section>
                </>
              ) : (
                <section>
                  <h4>How each episode works</h4>
                  <p className="pl-rest">{item.mechanic}</p>
                </section>
              )}
            </div>
          )}
          <button type="button" className="pl-more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? "Hide details" : isPillar ? `Details · ${item.exampleTopics.length} example topics` : "How it works"}
            <Icon name="down" size={14} />
          </button>
        </div>

      {!readOnly && (
        <footer className="pl-foot">
          {rework.pending ? (
            <Thinking label={`Reworking this ${noun}`} />
          ) : writing ? (
            <form
              className="pl-feedback-form"
              onSubmit={(e) => {
                e.preventDefault();
                review.run(() => reviewPillarItem(clientId, kind, index, { feedback: draft.trim() || null }), () => setWriting(false));
              }}
            >
              <label className="sr-only" htmlFor={`fb-${kind}-${index}`}>Feedback on {item.name}</label>
              <textarea
                id={`fb-${kind}-${index}`}
                className="textarea"
                rows={3}
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={`What should change? e.g. too broad, focus on SME owners in Singapore`}
              />
              <div className="pl-foot-row">
                <button type="submit" className="btn" disabled={review.pending}>Save feedback</button>
                {editable && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!draft.trim()}
                    onClick={() => {
                      setWriting(false);
                      rework.run(() => regeneratePillarItem(clientId, kind, index, draft), undefined, `${noun === "pillar" ? "Pillar" : "Series idea"} reworked. Review it again.`);
                    }}
                  >
                    Rework with this feedback
                  </button>
                )}
                <button type="button" className="btn-link" onClick={() => setWriting(false)}>Cancel</button>
              </div>
            </form>
          ) : (
            <>
              {item.feedback && (
                <blockquote className="pl-feedback">
                  <span className="pl-feedback-label">Your feedback</span>
                  {item.feedback}
                </blockquote>
              )}
              <div className="pl-foot-row">
                <button type="button" className="btn" onClick={() => { setDraft(item.feedback ?? ""); setWriting(true); }}>
                  <Icon name="pencil" size={14} /> {item.feedback ? "Edit feedback" : "Give feedback"}
                </button>
                {editable && (
                  <button type="button" className="btn" onClick={() => rework.run(() => regeneratePillarItem(clientId, kind, index), undefined, `${noun === "pillar" ? "Pillar" : "Series idea"} reworked. Review it again.`)}>
                    {item.feedback ? "Rework with feedback" : `Rework this ${noun}`}
                  </button>
                )}
                {item.previous && (
                  <button type="button" className="btn-link" disabled={review.pending} onClick={() => review.run(() => restorePillarItem(clientId, kind, index), undefined, "Previous version restored")}>
                    Undo rework
                  </button>
                )}
              </div>
            </>
          )}
        </footer>
      )}
    </article>
  );
}

function AddItem({ clientId, kind }: { clientId: string; kind: PillarKind }) {
  const add = useRun();
  const noun = kind === "pillar" ? "pillar" : "series idea";
  if (add.pending) return <div className="card pl-card"><Thinking label={`Finding another ${noun}`} /></div>;
  return (
    <button type="button" className="ov-add pl-add" onClick={() => add.run(() => addPillarItem(clientId, kind), undefined, `New ${noun} added`)}>
      <Icon name="plus" size={14} /> Suggest another {noun}
    </button>
  );
}

function FunDial({ clientId, level, approved }: { clientId: string; level: number; approved: boolean }) {
  const [value, setValue] = useState(level);
  useEffect(() => setValue(level), [level]);
  const save = useRun();
  const cur = FUN_LEVELS[value - 1] ?? FUN_LEVELS[2];
  return (
    <div className="card pl-fun">
      <div className="pl-fun-top">
        <span className="pl-fun-title" id="fun-label">Fun level</span>
        <span className="pl-fun-name">{cur.name}</span>
      </div>
      <div className="pl-fun-scale" role="radiogroup" aria-labelledby="fun-label">
        {FUN_LEVELS.map((f) => (
          <button
            key={f.level}
            type="button"
            role="radio"
            aria-checked={value === f.level}
            aria-label={`${f.level}: ${f.name}`}
            className={`f-${f.level}`}
            disabled={save.pending}
            onClick={() => {
              if (f.level === value) return;
              setValue(f.level);
              save.run(() => setFunLevel(clientId, f.level), undefined, `Fun level ${f.level}: ${f.name}`);
            }}
          >
            {f.level}
          </button>
        ))}
      </div>
      <div className="pl-fun-ends" aria-hidden><span>Strictly professional</span><span>Out of this world</span></div>
      <p className="note">
        {cur.hint} {approved ? "Applies to new premises, critiques and drafts." : "Applies the next time you regenerate, and carries into premises."}
      </p>
    </div>
  );
}

function ObjectiveMix({ mix }: { mix: Pillars["objectiveMix"] }) {
  const sorted = [...mix].sort((a, b) => EMPHASIS[b.emphasis] - EMPHASIS[a.emphasis]);
  return (
    <>
      <p className="pl-intro">What the content should do for the audience right now, from most to least weight. This shifts as the account grows.</p>
      <div className="card pl-mix">
        {sorted.map((o) => (
          <div key={o.objective} className="pl-mix-row">
            <div className="pl-mix-head">
              <span className="pl-mix-name">{o.objective}</span>
              <span className={`pl-meter e-${o.emphasis}`} aria-label={`${o.emphasis} emphasis`}>
                <i /><i /><i />
              </span>
              <span className={`pl-mix-level e-${o.emphasis}`}>{o.emphasis}</span>
            </div>
            <p className="pl-mix-why">{o.why}</p>
          </div>
        ))}
      </div>
    </>
  );
}

function Voice({ voice }: { voice: Pillars["voice"] }) {
  return (
    <>
      <p className="pl-intro">How every script, caption and on-screen line should sound.</p>
      <div className="pl-voice">
        <section className="card">
          <h4><span className="pl-voice-mark do"><Icon name="check" size={13} /></span> Do</h4>
          <ul>{voice.do.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </section>
        <section className="card">
          <h4><span className="pl-voice-mark dont"><Icon name="x" size={13} /></span> Don&apos;t</h4>
          <ul>{voice.dont.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </section>
      </div>
    </>
  );
}

