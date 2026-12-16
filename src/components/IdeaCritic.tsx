"use client";

import { critiqueIdea } from "@/app/strategy-actions";
import { CRITERIA, premiseBand, type Critique } from "@/lib/mcif";
import { fmtAge } from "@/lib/dates";
import { Thinking, useRun } from "./strategy/common";

/** The independent critic on a team idea: 10 criteria out of 50, plus the mandatory gates. */
export function IdeaCritic({ ideaId, critique: c, at, aiOn }: { ideaId: string; critique: Critique | null; at: string | null; aiOn: boolean }) {
  const { pending, run } = useRun();
  const go = () => run(() => critiqueIdea(ideaId), undefined, "Critic review ready");
  const total = c?.total ?? null;
  const weak = c ? c.scores.filter((x) => x.score <= 3).sort((a, b) => a.score - b.score) : [];

  return (
    <section className="card idea-critic" aria-busy={pending}>
      <div className="idea-critic-head">
        <div>
          <h3>Critic</h3>
          <p className="note">
            {c && at ? `Reviewed ${fmtAge(at)} · ready at 40/50` : "An independent review on 10 criteria and the brand gates. Ready at 40/50."}
          </p>
        </div>
        {c && total != null && (
          <span className={`score ${premiseBand(total)}`} style={{ fontSize: 16 }}>
            {total}/50 · {c.verdict}
          </span>
        )}
        {!pending && (
          <button type="button" className="btn" disabled={!aiOn} title={aiOn ? undefined : "AI is off"} onClick={go}>
            {c ? "Re-run critic" : "Run critic"}
          </button>
        )}
      </div>
      {pending && <Thinking label="Critic reviewing" />}
      {c && !pending && (
        <>
          <div className="bars" aria-label="Critic scores per criterion">
            {c.scores.map((x) => (
              <span key={x.criterion} data-s={x.score} title={`${x.criterion}: ${x.score}/5`} />
            ))}
          </div>
          <p className="idea-critic-sum">{c.summary}</p>
          <div className="kv">
            <span className="label">Weakest element</span>
            <div>{c.weakest}</div>
          </div>
          {weak.length > 0 && (
            <div className="kv">
              <span className="label">What would lift it</span>
              <ul className="idea-critic-fixes">
                {weak.slice(0, 4).map((x) => (
                  <li key={x.criterion}>
                    <strong>{x.criterion}</strong> ({x.score}/5): {x.improvement}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="chips-sm">
            {c.gates.map((g) => (
              <span key={g.gate} className={`gate ${g.status}`} title={g.note}>
                {g.status === "pass" ? "✓" : g.status === "fail" ? "✕" : "?"} {g.gate}
              </span>
            ))}
          </div>
          <details>
            <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 13 }}>Scores for all {CRITERIA.length} criteria</summary>
            {c.scores.map((x) => (
              <div key={x.criterion} className="crit-row">
                <strong>{x.criterion}</strong>
                <span className={`score ${x.score >= 4 ? "ready" : x.score === 3 ? "refine" : "rework"}`}>{x.score}/5</span>
                <div className="why">
                  {x.rationale}
                  {x.score < 5 && x.improvement ? ` Improve: ${x.improvement}` : ""}
                </div>
              </div>
            ))}
          </details>
        </>
      )}
    </section>
  );
}
