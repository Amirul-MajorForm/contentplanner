"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addShot, deleteShot, deleteShots, pasteShots, reorderShots, updateShot, type ShotPatch, type ShotRow } from "@/app/shot-actions";
import { TRACKED_LABEL, isMultiPaste, parsePaste, type PasteField, type ShotChangeItem, type TrackedField } from "@/lib/shots";
import { createPortal } from "react-dom";
import { fmtAge } from "@/lib/dates";
import { Icon } from "./Icon";
import { useToast } from "./Toast";

export const SHOT_TYPES = ["B-Roll", "Medium", "Wide"] as const;
type TickKey = "done" | "voDone" | "editDone";
const TICKS: [TickKey, string][] = [
  ["done", "Shot done"],
  ["voDone", "VO done"],
  ["editDone", "Edit done"],
];

/**
 * The shotlist as a production tracker. The team edits every cell; a client can add
 * shots, paste a script, fill the shot, VO, reference and comments columns, and
 * delete the rows they added.
 */
export function ShotList({
  ideaId,
  shots,
  canEdit,
  clientEdit = false,
  userId,
  history = {},
}: {
  ideaId: string;
  shots: ShotRow[];
  /** Team: every column, plus adding, deleting and reordering */
  canEdit: boolean;
  /** Client: the shot, VO, reference and comments columns only */
  clientEdit?: boolean;
  /** The viewer, so a client can delete the rows they added */
  userId?: string;
  /** Team only: cell history by shot id, newest first */
  history?: Record<string, ShotChangeItem[]>;
}) {
  const textEdit = canEdit || clientEdit;
  /** Add rows and paste: the team, and clients on ideas shared with them */
  const canAdd = textEdit;
  const canDelete = (r: ShotRow) => canEdit || (clientEdit && !!userId && r.createdById === userId);
  /** Wraps a tracked cell so the team can hover it for its change history. */
  const tracked = (r: ShotRow, field: TrackedField, cell: React.ReactNode) => {
    const h = (history[r.id] ?? []).filter((c) => c.field === field);
    if (!canEdit || !h.length) return cell;
    return (
      <HistoryTip items={h} label={TRACKED_LABEL[field]} clientLast={h[0].isClient}>
        {cell}
      </HistoryTip>
    );
  };
  const [rows, setRows] = useState(shots);
  useEffect(() => setRows(shots), [shots]);
  const [adding, startAdd] = useTransition();
  const router = useRouter();
  const toast = useToast();
  const focusId = useRef<string | null>(null);

  const save = async (id: string, patch: ShotPatch) => {
    const before = rows;
    setRows((rs) => rs.map((r) => (r.id === id ? ({ ...r, ...patch } as ShotRow) : r)));
    const res = await updateShot(id, patch);
    if (!res.ok) {
      setRows(before);
      toast(res.error, "error");
    }
  };

  const add = (afterId?: string) =>
    startAdd(async () => {
      const res = await addShot(ideaId, afterId);
      if (!res.ok) return toast(res.error, "error");
      focusId.current = res.data!.shot.id;
      const i = afterId ? rows.findIndex((r) => r.id === afterId) + 1 : rows.length;
      setRows((rs) => [...rs.slice(0, i), res.data!.shot, ...rs.slice(i)]);
      router.refresh();
    });

  const remove = async (r: ShotRow) => {
    if (!confirm(`Delete "${r.title}"?`)) return;
    setRows((rs) => rs.filter((x) => x.id !== r.id));
    const res = await deleteShot(r.id);
    if (!res.ok) toast(res.error, "error");
    router.refresh();
  };

  const count = (k: TickKey) => rows.filter((r) => r[k]).length;

  // Wrap long text or keep one line per row; remembered per browser.
  const [wrap, setWrap] = useState(false);
  useEffect(() => {
    try {
      setWrap(localStorage.getItem("shots-wrap") === "1");
    } catch {}
  }, []);
  const toggleWrap = () =>
    setWrap((w) => {
      try {
        localStorage.setItem("shots-wrap", w ? "0" : "1");
      } catch {}
      return !w;
    });

  // Selecting rows for a bulk delete. Shift-click selects a range.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const lastPicked = useRef<number | null>(null);
  const picked = rows.filter((r) => selected.has(r.id));
  const allPicked = rows.length > 0 && picked.length === rows.length;
  const pick = (i: number, on: boolean, shift: boolean) => {
    const last = lastPicked.current;
    const [a, b] = shift && last != null ? [Math.min(last, i), Math.max(last, i)] : [i, i];
    setSelected((cur) => {
      const next = new Set(cur);
      for (let k = a; k <= b; k++) on ? next.add(rows[k].id) : next.delete(rows[k].id);
      return next;
    });
    lastPicked.current = i;
  };
  const removePicked = async () => {
    const ids = picked.map((r) => r.id);
    if (!ids.length || !confirm(`Delete ${ids.length} shot${ids.length === 1 ? "" : "s"}? This can't be undone.`)) return;
    const before = rows;
    setRows((rs) => rs.filter((r) => !selected.has(r.id)));
    setSelected(new Set());
    const res = await deleteShots(ideaId, ids);
    if (!res.ok) {
      setRows(before);
      return toast(res.error, "error");
    }
    toast(`Deleted ${res.data!.deleted} shot${res.data!.deleted === 1 ? "" : "s"}`);
    router.refresh();
  };

  // Reordering: drag the handle, or focus it and use the arrow keys.
  const tbody = useRef<HTMLTableSectionElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: string; to: number } | null>(null);
  const focusGrip = useRef<string | null>(null);
  useEffect(() => {
    if (!focusGrip.current) return;
    document.querySelector<HTMLButtonElement>(`[data-grip="${focusGrip.current}"]`)?.focus();
    focusGrip.current = null;
  }, [rows]);
  /** Moves row `from` so it lands before what is now row `to` (0..length). */
  const moveTo = (from: number, to: number) => {
    if (to < 0 || to > rows.length || to === from || to === from + 1) return;
    const before = rows;
    const next = [...rows];
    const [r] = next.splice(from, 1);
    next.splice(to > from ? to - 1 : to, 0, r);
    focusGrip.current = r.id;
    setRows(next);
    reorderShots(ideaId, next.map((x) => x.id)).then((res) => {
      if (!res.ok) {
        setRows(before);
        toast(res.error, "error");
      } else router.refresh();
    });
  };
  const startDrag = (e: React.PointerEvent<HTMLButtonElement>, from: number) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    const id = rows[from].id;
    const y0 = e.clientY;
    let moved = false;
    let to = from;
    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientY - y0) < 4) return;
      moved = true;
      const trs = Array.from(tbody.current?.rows ?? []);
      to = trs.length;
      for (let k = 0; k < trs.length; k++) {
        const b = trs[k].getBoundingClientRect();
        if (ev.clientY < b.top + b.height / 2) {
          to = k;
          break;
        }
      }
      const sc = scroller.current;
      if (sc) {
        const b = sc.getBoundingClientRect();
        if (ev.clientY < b.top + 48) sc.scrollTop -= 14;
        else if (ev.clientY > b.bottom - 32) sc.scrollTop += 14;
      }
      setDrag({ id, to });
    };
    const end = (commit: boolean) => () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancel);
      setDrag(null);
      if (commit && moved) moveTo(from, to);
    };
    const up = end(true);
    const cancel = end(false);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", cancel);
  };
  const [pasting, startPaste] = useTransition();
  const [panel, setPanel] = useState(false);

  /** Spreads pasted lines down the column from row `start`, adding shots as needed. */
  const paste = (start: number, field: PasteField, text: string) => {
    const parsed = parsePaste(text, field);
    if (!parsed.length) return;
    // Warn before replacing filled cells below the one being pasted into.
    const keyOf = (f: PasteField) => (f === "title" ? "title" : f) as keyof ShotRow;
    const replaced = parsed.slice(1).reduce((n, row, k) => {
      const r = rows[start + 1 + k];
      if (!r) return n;
      return n + Object.keys(row).filter((f) => f !== "title" ? r[keyOf(f as PasteField)] : r.title && !/^(New shot|Shot \d+)$/.test(r.title)).length;
    }, 0);
    if (replaced && !confirm(`This replaces ${replaced} filled cell${replaced === 1 ? "" : "s"} in the rows below. Carry on?`)) return;
    startPaste(async () => {
      const res = await pasteShots(ideaId, { start, rows: parsed });
      if (!res.ok) return toast(res.error, "error");
      const d = res.data!;
      setRows(d.shots);
      setPanel(false);
      toast(
        [d.filled && `Filled ${d.filled} row${d.filled === 1 ? "" : "s"}`, d.added && `added ${d.added} shot${d.added === 1 ? "" : "s"}`].filter(Boolean).join(", ").replace(/^a/, "A") +
          (d.skippedLinks ? `. ${d.skippedLinks} link${d.skippedLinks === 1 ? " wasn't" : "s weren't"} a full https:// link and ${d.skippedLinks === 1 ? "was" : "were"} left out` : ""),
      );
      router.refresh();
    });
  };
  const onPaste = (i: number, field: PasteField) => (text: string) => {
    if (!canAdd) return false;
    if (!isMultiPaste(text)) return false;
    paste(i, field, text);
    return true;
  };

  return (
    <div className="shots">
      <div className="shots-top">
        <div className="shots-tally" aria-live="polite">
          {TICKS.map(([k, label]) => (
            <span key={k} className={rows.length && count(k) === rows.length ? "all" : ""}>
              {label.replace(" done", "")} <b>{count(k)}</b>/{rows.length}
            </span>
          ))}
        </div>
        <div className="shots-top-acts">
          <button type="button" className="btn" aria-pressed={wrap} onClick={toggleWrap} title={wrap ? "Show one line per row" : "Show all the text"}>
            <Icon name="text" size={14} /> {wrap ? "Wrapped" : "Wrap text"}
          </button>
        {canAdd && (
          <>
            <button type="button" className="btn" aria-expanded={panel} disabled={pasting} onClick={() => setPanel((x) => !x)}>
              <Icon name="copy" size={14} /> {pasting ? "Pasting…" : "Paste script"}
            </button>
            <button type="button" className="btn" disabled={adding} onClick={() => add()}>
              <Icon name="plus" size={14} /> Add shot
            </button>
          </>
        )}
        </div>
      </div>
      {canEdit && picked.length > 0 && (
        <div className="shots-selbar" role="region" aria-label="Selected shots">
          <span>
            <b>{picked.length}</b> selected
          </span>
          <button type="button" className="btn btn-danger" onClick={removePicked}>
            <Icon name="trash" size={14} /> Delete
          </button>
          <button type="button" className="btn-link" onClick={() => setSelected(new Set())}>
            Clear
          </button>
        </div>
      )}
      {canAdd && panel && <PastePanel rows={rows} pending={pasting} onCancel={() => setPanel(false)} onPaste={paste} />}

      {rows.length === 0 ? (
        <p className="note">
          No shots yet.{canEdit ? " Add the first one." : canAdd ? " If you have particular shots in mind, add them or paste a list." : ""}
        </p>
      ) : (
        <div ref={scroller} className={`shots-scroll${wrap ? " wrap" : ""}${drag ? " dragging" : ""}`} tabIndex={0} aria-label="Shotlist">
          <table className="shots-table">
            <thead>
              <tr>
                {canEdit && (
                  <th className="c-sel">
                    <input
                      type="checkbox"
                      className="shots-check sel"
                      aria-label="Select all shots"
                      checked={allPicked}
                      ref={(el) => {
                        if (el) el.indeterminate = picked.length > 0 && !allPicked;
                      }}
                      onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())}
                    />
                  </th>
                )}
                <th className="c-n">#</th>
                <th className="c-shot">Shot</th>
                {TICKS.map(([k, label]) => (
                  <th key={k} className="c-tick">{label}</th>
                ))}
                <th className="c-type">Shot type</th>
                <th className="c-loc">Location</th>
                <th className="c-vo">VO</th>
                <th className="c-ref">Reference / Drive</th>
                <th className="c-com">Comments</th>
                {canAdd && <th className="c-act"><span className="sr-only">Actions</span></th>}
              </tr>
            </thead>
            <tbody ref={tbody}>
              {rows.map((r, i) => (
                <tr
                  key={r.id}
                  className={[
                    r.done && r.voDone && r.editDone ? "complete" : "",
                    selected.has(r.id) ? "picked" : "",
                    drag?.id === r.id ? "drag-src" : "",
                    drag && drag.to === i && drag.id !== r.id && rows[i - 1]?.id !== drag.id ? "drop-before" : "",
                    drag && i === rows.length - 1 && drag.to === rows.length && drag.id !== r.id ? "drop-after" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  {canEdit && (
                    <td className="c-sel">
                      <input
                        type="checkbox"
                        className="shots-check sel"
                        aria-label={`Select shot ${i + 1}`}
                        checked={selected.has(r.id)}
                        onClick={(e) => pick(i, e.currentTarget.checked, e.shiftKey)}
                        onChange={() => {}}
                      />
                    </td>
                  )}
                  <td className="c-n">
                    {canEdit ? (
                      <button
                        type="button"
                        className="shots-grip"
                        data-grip={r.id}
                        aria-label={`Shot ${i + 1}. Drag to move, or use the up and down arrow keys`}
                        title="Drag to move"
                        onPointerDown={(e) => startDrag(e, i)}
                        onKeyDown={(e) => {
                          if (e.key === "ArrowUp") {
                            e.preventDefault();
                            moveTo(i, i - 1);
                          } else if (e.key === "ArrowDown") {
                            e.preventDefault();
                            moveTo(i, i + 2);
                          }
                        }}
                      >
                        <span className="num">{i + 1}</span>
                        <Icon name="grip" size={14} />
                      </button>
                    ) : (
                      i + 1
                    )}
                  </td>
                  <td className="c-shot">
                    {tracked(r, "title", <Cell value={r.title} edit={textEdit} multiline label={`Shot ${i + 1} description`} autoFocus={focusId.current === r.id} required onSave={(v) => save(r.id, { title: v })} onPasteMany={onPaste(i, "title")} />)}
                  </td>
                  {TICKS.map(([k, label]) => (
                    <td key={k} className="c-tick">
                      <input
                        type="checkbox"
                        className="shots-check"
                        checked={r[k]}
                        disabled={!canEdit}
                        aria-label={`Shot ${i + 1} ${label.toLowerCase()}`}
                        onChange={(e) => save(r.id, { [k]: e.target.checked })}
                      />
                    </td>
                  ))}
                  <td className="c-type">
                    {canEdit ? (
                      <select className="shots-input" aria-label={`Shot ${i + 1} type`} value={r.shotType ?? ""} onChange={(e) => save(r.id, { shotType: e.target.value })}>
                        <option value="">Choose</option>
                        {SHOT_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                        {r.shotType && !SHOT_TYPES.includes(r.shotType as (typeof SHOT_TYPES)[number]) && <option value={r.shotType}>{r.shotType}</option>}
                      </select>
                    ) : (
                      r.shotType
                    )}
                  </td>
                  <td className="c-loc">
                    <Cell value={r.location ?? ""} edit={canEdit} label={`Shot ${i + 1} location`} placeholder="Where" onSave={(v) => save(r.id, { location: v })} onPasteMany={onPaste(i, "location")} />
                  </td>
                  <td className="c-vo">
                    {tracked(r, "notes", <Cell value={r.notes ?? ""} edit={textEdit} multiline label={`Shot ${i + 1} voiceover`} placeholder="Voiceover line" onSave={(v) => save(r.id, { notes: v })} onPasteMany={onPaste(i, "notes")} />)}
                  </td>
                  <td className="c-ref">
                    {tracked(r, "refUrl", <div className="shots-ref">
                      {textEdit && <Cell value={r.refUrl ?? ""} edit label={`Shot ${i + 1} reference link`} placeholder="Paste a link" onSave={(v) => save(r.id, { refUrl: v })} onPasteMany={onPaste(i, "refUrl")} />}
                      {r.refUrl && (
                        <a href={r.refUrl} target="_blank" rel="noreferrer" className="shots-open" title={r.refUrl}>
                          {textEdit ? <Icon name="external" size={14} /> : <>Open <Icon name="external" size={12} /></>}
                          {textEdit && <span className="sr-only">Open link</span>}
                        </a>
                      )}
                    </div>)}
                  </td>
                  <td className="c-com">
                    {tracked(r, "comments", <Cell value={r.comments ?? ""} edit={textEdit} multiline label={`Shot ${i + 1} comments`} placeholder={canEdit ? "Notes for the crew" : "Add a note"} onSave={(v) => save(r.id, { comments: v })} onPasteMany={onPaste(i, "comments")} />)}
                  </td>
                  {canAdd && (
                    <td className="c-act">
                      <div className="shots-actions">
                        <button type="button" className="icon-btn" title="Add a shot below" aria-label={`Add a shot below shot ${i + 1}`} disabled={adding} onClick={() => add(r.id)}>
                          <Icon name="plus" size={14} />
                        </button>
                        {canDelete(r) && (
                          <button type="button" className="icon-btn" title="Delete shot" aria-label={`Delete shot ${i + 1}`} onClick={() => remove(r)}>
                            <Icon name="trash" size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** An inline field that saves when you leave it. */
function Cell({
  value,
  edit,
  multiline,
  label,
  placeholder,
  required,
  autoFocus,
  onSave,
  onPasteMany,
}: {
  value: string;
  edit: boolean;
  multiline?: boolean;
  label: string;
  placeholder?: string;
  required?: boolean;
  autoFocus?: boolean;
  onSave: (v: string) => void;
  /** Gets a multi-line or spreadsheet paste; returns true when it handled it. */
  onPasteMany?: (text: string) => boolean;
}) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  // Long text shows as one line; it opens up while you edit it.
  const [open, setOpen] = useState(!!autoFocus);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [v, open]);
  if (!edit) return <span className="shots-text" title={value || undefined}>{value}</span>;
  const commit = () => {
    setOpen(false);
    const next = v.trim();
    if (next === value.trim()) return;
    if (required && !next) return setV(value);
    onSave(next);
  };
  if (multiline && !open)
    return (
      <button type="button" className={`shots-line${v ? "" : " empty"}`} aria-label={`${label}: ${v || "empty"}. Edit`} title={v || undefined} onClick={() => setOpen(true)} onFocus={() => setOpen(true)}>
        {v || placeholder || ""}
      </button>
    );
  const common = {
    className: "shots-input",
    "aria-label": label,
    placeholder,
    value: v,
    autoFocus: autoFocus || (multiline && open),
    onBlur: commit,
    onPaste: (e: React.ClipboardEvent<HTMLTextAreaElement | HTMLInputElement>) => {
      const text = e.clipboardData.getData("text/plain");
      if (onPasteMany && onPasteMany(text)) {
        e.preventDefault();
        setV(value);
        setOpen(false);
        e.currentTarget.blur();
      }
    },
  };
  return multiline ? (
    <textarea
      {...common}
      ref={ref}
      rows={1}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (e.key === "Escape") setV(value);
      }}
    />
  ) : (
    <input
      {...common}
      onChange={(e) => setV(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setV(value);
      }}
    />
  );
}

const PASTE_COLUMNS: { id: PasteField; label: string }[] = [
  { id: "notes", label: "VO" },
  { id: "title", label: "Shot" },
  { id: "comments", label: "Comments" },
];

/** Paste a whole script or shotlist: one row per paragraph, or keep columns from a spreadsheet. */
function PastePanel({ rows, pending, onCancel, onPaste }: { rows: ShotRow[]; pending: boolean; onCancel: () => void; onPaste: (start: number, field: PasteField, text: string) => void }) {
  const [text, setText] = useState("");
  const [field, setField] = useState<PasteField>("notes");
  const isEmpty = (r: ShotRow) => (field === "title" ? !r.title || /^(New shot|Shot \d+)$/.test(r.title) : !r[field as keyof ShotRow]);
  const firstFree = (() => {
    const i = rows.findIndex(isEmpty);
    return i < 0 ? rows.length : i;
  })();
  const [start, setStart] = useState<number | null>(null);
  const from = start ?? firstFree;
  const parsed = parsePaste(text, field);
  const fills = Math.max(0, Math.min(parsed.length, rows.length - from));
  const adds = parsed.length - fills;
  const tabbed = text.includes("\t");
  return (
    <form
      className="shots-paste"
      onSubmit={(e) => {
        e.preventDefault();
        onPaste(from, field, text);
      }}
    >
      <div className="shots-paste-head">
        <div className="seg" role="group" aria-label="Paste into column">
          {PASTE_COLUMNS.map((c) => (
            <button key={c.id} type="button" aria-pressed={field === c.id} onClick={() => setField(c.id)}>
              {c.label}
            </button>
          ))}
        </div>
        <label className="shots-paste-from">
          Start at
          <select className="input" value={from} onChange={(e) => setStart(Number(e.target.value))}>
            {rows.map((r, i) => (
              <option key={r.id} value={i}>
                Row {i + 1}
              </option>
            ))}
            <option value={rows.length}>After the last row</option>
          </select>
        </label>
      </div>
      <label className="sr-only" htmlFor="shots-paste-text">
        Script or shotlist to paste
      </label>
      <textarea
        id="shots-paste-text"
        className="textarea"
        rows={6}
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={"Paste the script here. Each paragraph becomes its own row.\n\nCopying from Google Sheets or Excel keeps the columns, starting from the column you pick."}
      />
      <div className="shots-paste-foot">
        <span className="note" aria-live="polite">
          {parsed.length
            ? `${parsed.length} ${tabbed ? "row" : "line"}${parsed.length === 1 ? "" : "s"}${fills ? `, fills rows ${from + 1} to ${from + fills}` : ""}${adds ? `${fills ? " and" : ","} adds ${adds} new shot${adds === 1 ? "" : "s"}` : ""}`
            : "Tip: you can also paste straight into any cell in the table."}
        </span>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={pending || !parsed.length}>
          {pending ? "Pasting…" : "Paste"}
        </button>
      </div>
    </form>
  );
}

/** Hover or focus a cell to see who changed it and when. Client edits are flagged. */
function HistoryTip({ items, label, clientLast, children }: { items: ShotChangeItem[]; label: string; clientLast: boolean; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; up: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const b = box.current?.getBoundingClientRect();
      if (!b) return;
      const up = b.bottom + 260 > window.innerHeight;
      setPos({ x: Math.min(Math.max(8, b.left), window.innerWidth - 328), y: up ? b.top - 6 : b.bottom + 6, up });
    }, 250);
  };
  const hide = () => {
    if (timer.current) clearTimeout(timer.current);
    setPos(null);
  };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const show6 = items.slice(0, 6);
  const fmt = (v: string | null) => (v ? (v.length > 140 ? `${v.slice(0, 140)}…` : v) : "empty");
  return (
    <div ref={box} className={`shots-hist${clientLast ? " by-client" : ""}`} onMouseEnter={show} onMouseLeave={hide} onFocusCapture={hide}>
      {children}
      {clientLast && <span className="shots-hist-dot" aria-hidden="true" />}
      <span className="sr-only">{`${label} last changed by ${items[0].by}${items[0].isClient ? " (client)" : ""}`}</span>
      {pos &&
        createPortal(
          <div className="shots-hist-pop" role="tooltip" style={{ left: pos.x, top: pos.y, transform: pos.up ? "translateY(-100%)" : undefined }}>
            <div className="shots-hist-title">{label} history</div>
            <ol>
              {show6.map((c, k) => (
                <li key={k}>
                  <div className="shots-hist-who">
                    <b>{c.by}</b>
                    {c.isClient && <span className="shots-hist-tag">Client</span>}
                    <span>{fmtAge(c.at)}</span>
                  </div>
                  <div className="shots-hist-diff">
                    <del>{fmt(c.before)}</del>
                    <ins>{fmt(c.after)}</ins>
                  </div>
                </li>
              ))}
            </ol>
            {items.length > 6 && <div className="shots-hist-more">and {items.length - 6} earlier change{items.length - 6 === 1 ? "" : "s"}</div>}
          </div>,
          document.body,
        )}
    </div>
  );
}
