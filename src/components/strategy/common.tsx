"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "../Icon";
import { useShell } from "../Shell";
import { useToast } from "../Toast";
import { STAGES } from "@/lib/mcif";
import type { ActionResult } from "@/app/actions";

/** Runs a server action with pending state, toasts errors, refreshes on success. */
export function useRun() {
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const run = <T,>(fn: () => Promise<ActionResult<T>>, done?: (data: T | undefined) => void, okText?: string) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast(r.error, "error");
      else {
        if (okText) toast(okText);
        done?.(r.data);
        router.refresh();
      }
    });
  return { pending, run };
}

/** Seconds since `on` became true, for "this can take a minute" hints. */
export function useElapsed(on: boolean, since?: Date | null) {
  const from = since ? new Date(since).getTime() : null;
  const [s, setS] = useState(0);
  useEffect(() => {
    if (!on) return;
    const t0 = from ?? Date.now();
    const tick = () => setS(Math.max(0, Math.round((Date.now() - t0) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [on, from]);
  return s;
}

export function Thinking({ label = "Claude is thinking", since }: { label?: string; since?: Date | null }) {
  const s = useElapsed(true, since);
  return (
    <span className="busy-note" role="status">
      <span className="spinner" aria-hidden="true" />
      {label}… {s > 4 ? `${s}s · this can take a minute` : ""}
    </span>
  );
}

export function StrategyHeader({
  clientId,
  clientName,
  view,
  progress,
  aiOn,
  right,
}: {
  clientId: string;
  clientName: string;
  view: "brain" | "premises";
  progress: boolean[];
  aiOn: boolean;
  right?: React.ReactNode;
}) {
  const { openDrawer } = useShell();
  const current = progress.findIndex((d) => !d);
  const base = `/c/${clientId}/strategy`;
  return (
    <header className="header">
      <div className="header-row">
        <button type="button" className="icon-btn alt only-mobile" onClick={openDrawer} aria-label="Open menu">
          <Icon name="menu" size={20} />
        </button>
        <div className="header-title">
          <h1>Strategy</h1>
          <div className="sub">{clientName} · content intelligence</div>
        </div>
        <nav className="view-tabs only-desktop" aria-label="Strategy views">
          <Link href={base} aria-current={view === "brain" ? "page" : undefined}>Brain</Link>
          <Link href={`${base}/premises`} aria-current={view === "premises" ? "page" : undefined}>Premises</Link>
        </nav>
        {right}
      </div>
      <nav className="view-tabs only-mobile" aria-label="Strategy views" style={{ marginTop: 10, display: "flex" }}>
        <Link href={base} aria-current={view === "brain" ? "page" : undefined} style={{ flex: 1, justifyContent: "center" }}>Brain</Link>
        <Link href={`${base}/premises`} aria-current={view === "premises" ? "page" : undefined} style={{ flex: 1, justifyContent: "center" }}>Premises</Link>
      </nav>
      <ol className="stage-rail" aria-label="Framework stages">
        {STAGES.map((s, i) => (
          <li key={s} data-state={progress[i] ? "done" : i === current ? "current" : "todo"}>
            {i + 1} {s}
            {s === "Learn" ? " (soon)" : ""}
          </li>
        ))}
      </ol>
      {!aiOn && (
        <div className="banner warn" style={{ marginTop: 10 }}>
          AI is off. Add ANTHROPIC_API_KEY to the app&apos;s environment to generate audiences, positioning and premises. You can still
          run discovery and build the evidence bank.
        </div>
      )}
    </header>
  );
}

export function EvidenceChips({ codes, lookup }: { codes: number[]; lookup: Record<number, string> }) {
  if (!codes?.length) return null;
  return (
    <div className="chips-sm">
      {codes.map((c) => (
        <span key={c} className="ev-chip" title={lookup[c] ?? "Not in the evidence bank"}>
          E{c}
        </span>
      ))}
    </div>
  );
}
