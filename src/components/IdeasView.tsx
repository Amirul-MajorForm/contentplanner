"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Format, Stage } from "@prisma/client";
import { Icon } from "./Icon";
import { Greeting } from "./Greeting";
import { DeleteIdeaSheet } from "./DeleteIdeaSheet";
import { TagPicker } from "./TagPicker";
import { StageMenu } from "./StageMenu";
import { useToast } from "./Toast";
import { setStage as saveStage } from "@/app/actions";
import { useShell } from "./Shell";
import type { IdeaListItem } from "@/lib/ideas";
import { premiseBand } from "@/lib/mcif";
import { DASH, IDEA_FORMATS, FORMAT_LABEL, STAGES, STAGE_LABEL, platformsText } from "@/lib/constants";
import { daysFromToday, fmtAge, fmtDay, monthName } from "@/lib/dates";

type Props = {
  ideas: IdeaListItem[];
  initialStage: Stage;
  initialFormat: Format | "all";
  initialQuery: string;
};

function needsDecision(i: IdeaListItem) {
  if (i.stage !== "idea" && i.stage !== "shortlist") return false;
  const d = daysFromToday(i.voteClosesAt);
  return d !== null && d <= 0;
}

function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

export function IdeasView({ ideas: allIdeas, initialStage, initialFormat, initialQuery }: Props) {
  const { client, user, openDrawer, openCapture } = useShell();
  const router = useRouter();
  const [deleting, setDeleting] = useState<IdeaListItem | null>(null);
  // Deleted ideas leave the list at once, before the refreshed list arrives.
  const [gone, setGone] = useState<Set<string>>(() => new Set());
  // Stage changes show at once; the refreshed list from the server replaces them.
  const [moved, setMoved] = useState<Record<string, Stage>>({});
  useEffect(() => setMoved({}), [allIdeas]);
  const ideas = useMemo(
    () => allIdeas.filter((i) => !gone.has(i.id)).map((i) => (moved[i.id] ? { ...i, stage: moved[i.id] } : i)),
    [allIdeas, gone, moved],
  );
  const toast = useToast();
  const moveIdea = async (i: IdeaListItem, to: Stage) => {
    setMoved((m) => ({ ...m, [i.id]: to }));
    const r = await saveStage(i.id, to);
    if (!r.ok) {
      setMoved((m) => ({ ...m, [i.id]: i.stage }));
      return toast(r.error ?? "Couldn't move the idea", "error");
    }
    toast(`Moved “${i.title.length > 40 ? `${i.title.slice(0, 40)}…` : i.title}” to ${STAGE_LABEL[to]}`);
    router.refresh();
  };

  // List or tiles, remembered on this device.
  const [view, setView] = useState<"list" | "tiles">("list");
  useEffect(() => {
    if (localStorage.getItem("cl.ideas.view") === "tiles") setView("tiles");
  }, []);
  const pickView = (v: "list" | "tiles") => {
    setView(v);
    localStorage.setItem("cl.ideas.view", v);
  };
  const [stage, setStage] = useState<Stage>(initialStage);
  const [format, setFormat] = useState<Format | "all">(initialFormat);
  const [tagFilter, setTagFilter] = useState<string | null>(null);
  const [query, setQuery] = useState(initialQuery);
  const [searchOpen, setSearchOpen] = useState(!!initialQuery);
  const searchRef = useRef<HTMLInputElement>(null);
  const desktopSearchRef = useRef<HTMLInputElement>(null);

  // Keep filters in the URL so they can be shared, without a server round trip.
  useEffect(() => {
    const p = new URLSearchParams();
    if (stage !== "idea") p.set("stage", stage);
    if (format !== "all") p.set("format", format);
    if (query.trim()) p.set("q", query.trim());
    const qs = p.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  }, [stage, format, query]);

  // "/" focuses search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== "/" || t.closest("input, textarea, select")) return;
      e.preventDefault();
      if (window.matchMedia("(min-width: 768px)").matches) desktopSearchRef.current?.focus();
      else {
        setSearchOpen(true);
        setTimeout(() => searchRef.current?.focus(), 0);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const q = query.trim().toLowerCase();
  const matching = useMemo(
    () =>
      q
        ? ideas.filter((i) =>
            [i.title, i.notes ?? "", i.ownerName ?? ""].some((s) => s.toLowerCase().includes(q)),
          )
        : ideas,
    [ideas, q],
  );

  const stageCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const i of matching) c[i.stage] = (c[i.stage] ?? 0) + 1;
    return c;
  }, [matching]);

  const inStage = matching.filter((i) => i.stage === stage);
  const formatCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const i of inStage) for (const f of i.formats) c[f] = (c[f] ?? 0) + 1;
    return c;
  }, [inStage]);
  const byFormat = format === "all" ? inStage : inStage.filter((i) => i.formats.includes(format));
  const tagOptions = client.ideaTags ?? [];
  const tagCounts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const i of byFormat) for (const t of i.tags) c[t] = (c[t] ?? 0) + 1;
    return c;
  }, [byFormat]);
  const visible = tagFilter ? byFormat.filter((i) => i.tags.includes(tagFilter)) : byFormat;

  const visibleStages = STAGES.filter((s) => (stageCounts[s.id] ?? 0) > 0 || s.id === stage);
  const archivedCount = stageCounts.archived ?? 0;

  // Groups
  const decision = visible.filter(needsDecision);
  const rest = visible.filter((i) => !needsDecision(i));
  let groups: { label: string; items: IdeaListItem[] }[];
  if (stage === "confirmed") {
    const sorted = [...rest].sort(
      (a, b) => (a.shootDate ? Date.parse(a.shootDate) : Infinity) - (b.shootDate ? Date.parse(b.shootDate) : Infinity),
    );
    groups = [{ label: "By shoot date", items: sorted }];
  } else if (stage === "posted" || stage === "archived") {
    groups = [{ label: stage === "posted" ? "Posted" : "Archived", items: rest }];
  } else {
    const week = rest.filter((i) => -(daysFromToday(i.createdAt) ?? 99) < 7);
    const older = rest.filter((i) => -(daysFromToday(i.createdAt) ?? 99) >= 7);
    groups = [
      { label: "New this week", items: week },
      { label: "Earlier", items: older },
    ];
  }
  if (decision.length) groups.unshift({ label: "Needs a decision", items: decision });
  groups = groups.filter((g) => g.items.length);

  const total = ideas.filter((i) => i.stage !== "archived").length;

  const stageSeg = visibleStages.length < 2 ? null : (
    <div className="seg" role="tablist" aria-label="Stage">
      {visibleStages.map((s) => (
        <button
          key={s.id}
          type="button"
          role="tab"
          aria-selected={stage === s.id}
          onClick={() => {
            setStage(s.id);
            setFormat("all");
          }}
        >
          {s.label}
          {stageCounts[s.id] ? <span className="count">{stageCounts[s.id]}</span> : null}
        </button>
      ))}
      {stage === "archived" && (
        <button type="button" role="tab" aria-selected>
          Archived <span className="count">{archivedCount}</span>
        </button>
      )}
    </div>
  );

  return (
    <>
      <header className="header">
        <div className="header-row">
          <button type="button" className="icon-btn alt only-mobile" onClick={openDrawer} aria-label="Open menu">
            <Icon name="menu" size={20} />
          </button>
          <div className="header-title">
            <h1>
              <span className="only-mobile">{client.name}</span>
              <span className="only-desktop"><Greeting /></span>
            </h1>
            <div className="sub">
              <span className="only-mobile">
                <Greeting /> · {monthName()}
              </span>
              <span className="only-desktop">
                Ideas for {client.name} · {monthName()} · {plural(total, "idea")}
              </span>
            </div>
          </div>
          <div className="header-controls only-desktop">
            {stageSeg}
            <label className="sr-only" htmlFor="search-desktop">
              Search ideas
            </label>
            <input
              id="search-desktop"
              ref={desktopSearchRef}
              className="input"
              style={{ width: 220 }}
              type="search"
              placeholder="Search ideas"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button type="button" className="btn btn-primary" onClick={openCapture} title="New idea (n)">
              <Icon name="plus" size={15} /> New idea
            </button>
          </div>
          <button
            type="button"
            className="icon-btn only-mobile"
            aria-label={searchOpen ? "Close search" : "Search ideas"}
            aria-expanded={searchOpen}
            onClick={() => {
              if (searchOpen) setQuery("");
              setSearchOpen(!searchOpen);
              if (!searchOpen) setTimeout(() => searchRef.current?.focus(), 0);
            }}
          >
            <Icon name={searchOpen ? "x" : "search"} size={20} />
          </button>
        </div>
        {searchOpen && (
          <div className="header-second only-mobile">
            <label className="sr-only" htmlFor="search-mobile">
              Search ideas
            </label>
            <input
              id="search-mobile"
              ref={searchRef}
              className="input"
              type="search"
              placeholder={`Search ${client.name} ideas`}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        )}
        {stageSeg && <div className="header-second only-mobile">{stageSeg}</div>}
      </header>

      <div className={`content ${view === "tiles" ? "content-tiles" : "content-narrow"}`}>
        {inStage.length > 0 && (
          <div className="chips" role="group" aria-label="Format">
            <button type="button" className="chip" aria-pressed={format === "all"} onClick={() => setFormat("all")}>
              All
            </button>
            {IDEA_FORMATS.filter((f) => formatCounts[f.id] || format === f.id).map((f) => (
              <button
                key={f.id}
                type="button"
                className="chip"
                aria-pressed={format === f.id}
                onClick={() => setFormat(format === f.id ? "all" : f.id)}
              >
                {f.plural} ({formatCounts[f.id] ?? 0})
              </button>
            ))}
            <div className="seg view-seg" role="group" aria-label="View">
              <button type="button" aria-pressed={view === "list"} onClick={() => pickView("list")} aria-label="List view" title="List">
                <Icon name="menu" size={16} />
              </button>
              <button type="button" aria-pressed={view === "tiles"} onClick={() => pickView("tiles")} aria-label="Tile view" title="Tiles">
                <Icon name="grid" size={16} />
              </button>
            </div>
          </div>
        )}
        {inStage.length > 0 && tagOptions.some((t) => tagCounts[t] || tagFilter === t) && (
          <div className="chips" role="group" aria-label="Tag">
            {tagOptions
              .filter((t) => tagCounts[t] || tagFilter === t)
              .map((t) => (
                <button key={t} type="button" className="chip" aria-pressed={tagFilter === t} onClick={() => setTagFilter(tagFilter === t ? null : t)}>
                  {t} ({tagCounts[t] ?? 0})
                </button>
              ))}
          </div>
        )}

        {groups.map((g) => (
          <section key={g.label} aria-label={g.label} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 className="group-label" style={{ margin: "4px 0 0" }}>
              {g.label}
            </h2>
            <div className={`idea-list${view === "tiles" ? " tiles" : ""}`}>
              {g.items.map((i) => (
                <IdeaRow
                  tile={view === "tiles"}
                  onStage={user.isTeam ? (to) => moveIdea(i, to) : undefined}
                  key={i.id}
                  idea={i}
                  clientId={client.id}
                  alert={g.label === "Needs a decision"}
                  onDelete={user.isTeam ? () => setDeleting(i) : undefined}
                />
              ))}
            </div>
          </section>
        ))}

        {visible.length === 0 && (
          <div className="card empty">
            {q
              ? `No ideas match “${query.trim()}” in ${stage === "idea" ? "Ideas" : stage}.`
              : stage === "idea"
                ? "No ideas yet. Tap “New idea” to add the first one."
                : `Nothing in ${STAGES.find((s) => s.id === stage)?.label ?? stage} yet.`}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "center" }}>
          {stage === "archived" ? (
            <button type="button" className="btn-link" onClick={() => setStage("idea")}>
              ← Back to ideas
            </button>
          ) : archivedCount > 0 ? (
            <button type="button" className="btn-link" style={{ color: "var(--text-muted)" }} onClick={() => setStage("archived")}>
              Show archived ({archivedCount})
            </button>
          ) : null}
        </div>
      </div>

      <button type="button" className="fab" onClick={openCapture}>
        <Icon name="plus" size={20} /> New idea
      </button>

      {deleting && (
        <DeleteIdeaSheet
          idea={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setGone((g) => new Set(g).add(deleting.id));
            setDeleting(null);
            router.refresh();
          }}
        />
      )}
    </>
  );
}

const CLIENT_TAG = { shared: "Shared with client", approved: "Client approved", changes_requested: "Client wants changes" };

function IdeaRow({
  idea: i,
  clientId,
  alert,
  onDelete,
  onStage,
  tile,
}: {
  idea: IdeaListItem;
  clientId: string;
  alert: boolean;
  onDelete?: () => void;
  onStage?: (to: Stage) => void;
  tile?: boolean;
}) {
  const score = i.keep - i.pass;
  const votes = i.keep + i.pass;

  let tag: React.ReactNode;
  if (alert) {
    const d = daysFromToday(i.voteClosesAt) ?? 0;
    tag = <span className="pill pill-warn">{d === 0 ? "Vote closes today" : "Vote closed, confirm?"}</span>;
  } else if (i.stage === "confirmed") {
    tag = <span className="tag">{i.shootDate ? `Shoot ${fmtDay(i.shootDate)}` : "No shoot date"}</span>;
  } else if (votes === 0) {
    tag = <span className="tag" aria-label="No votes yet">{DASH}</span>;
  } else {
    tag = (
      <span className={`tag ${score > 0 ? "good" : score < 0 ? "bad" : ""}`} title={`${i.keep} keep, ${i.pass} pass`}>
        {score > 0 ? "▲" : score < 0 ? "▼" : ""} {Math.abs(score)}
      </span>
    );
  }

  const meta = [i.ownerName ?? "No owner", fmtAge(i.createdAt)];
  if (i.postDate) meta.unshift(`Posts ${fmtDay(i.postDate)}`);
  if (i.dueDate) meta.unshift(`Due ${fmtDay(i.dueDate)}`);
  if (votes) meta.push(plural(votes, "vote"));
  if (i.comments) meta.push(plural(i.comments, "comment"));
  if (!votes && !i.comments) meta.push(i.refs ? "Reference attached" : "No votes yet");

  return (
    <div className="idea-item">
    <div className={`idea-row ${alert ? "alert" : ""}`}>
      <div className="top">
        {i.formats.map((f) => (
          <span key={f} className="pill pill-accent">{FORMAT_LABEL[f]}</span>
        ))}
        <TagPicker ideaId={i.id} tags={i.tags} />
        {!tile && <span className="plat">{platformsText(i.platforms)}</span>}
        {i.fromClient && <span className="pill pill-paused">{i.requestType === "edit" ? "Client edit brief" : "Client brief"}</span>}
        {i.critiqueScore != null && (
          <span className={`score ${premiseBand(i.critiqueScore)}`} title="Critic score">
            {i.critiqueScore}/50
          </span>
        )}
        {onStage && <StageMenu stage={i.stage} onChange={onStage} />}
        {!tile && tag}
      </div>
      {tile && (
        <div className="tile-sub">
          <span className="plat">{platformsText(i.platforms)}</span>
          {tag}
        </div>
      )}
      {/* The title link stretches over the whole card; the tag and delete buttons sit above it. */}
      <Link href={`/c/${clientId}/ideas/${i.id}`} className="title idea-link" title={i.title}>
        {i.title}
      </Link>
      <div className="meta">
        {meta.join(" · ")}
        {i.sharedWithClient && !i.fromClient && <span className="shared-tag">{CLIENT_TAG[i.clientDecision ?? "shared"]}</span>}
      </div>
    </div>
    {onDelete && (
      <button type="button" className="idea-del" onClick={onDelete} aria-label={`Delete ${i.title}`} title="Delete idea">
        <Icon name="trash" size={16} />
      </button>
    )}
    </div>
  );
}
