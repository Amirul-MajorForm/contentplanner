"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addShot, deleteShot, pasteShots, updateShot, type ShotPatch, type ShotRow } from "@/app/shot-actions";
import { isMultiPaste, parsePaste, type PasteField } from "@/lib/shots";
import { Icon } from "./Icon";
import { useToast } from "./Toast";

export const SHOT_TYPES = ["B-Roll", "Medium", "Wide"] as const;
type TickKey = "done" | "voDone" | "editDone";
const TICKS: [TickKey, string][] = [
  ["done", "Shot done"],
  ["voDone", "VO done"],
  ["editDone", "Edit done"],
];

/** The shotlist as a production tracker: team edits every cell, clients see progress read-only. */
export function ShotList({ ideaId, shots, canEdit }: { ideaId: string; shots: ShotRow[]; canEdit: boolean }) {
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
        {canEdit && (
          <div className="shots-top-acts">
            <button type="button" className="btn" aria-expanded={panel} disabled={pasting} onClick={() => setPanel((x) => !x)}>
              <Icon name="text" size={14} /> {pasting ? "Pasting…" : "Paste script"}
            </button>
            <button type="button" className="btn" disabled={adding} onClick={() => add()}>
              <Icon name="plus" size={14} /> Add shot
            </button>
          </div>
        )}
      </div>
      {canEdit && panel && <PastePanel rows={rows} pending={pasting} onCancel={() => setPanel(false)} onPaste={paste} />}

      {rows.length === 0 ? (
        <p className="note">No shots yet.{canEdit ? " Add the first one." : ""}</p>
      ) : (
        <div className="shots-scroll" tabIndex={0} aria-label="Shotlist">
          <table className="shots-table">
            <thead>
              <tr>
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
                {canEdit && <th className="c-act"><span className="sr-only">Actions</span></th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id} className={r.done && r.voDone && r.editDone ? "complete" : ""}>
                  <td className="c-n">{i + 1}</td>
                  <td className="c-shot">
                    <Cell value={r.title} edit={canEdit} multiline label={`Shot ${i + 1} description`} autoFocus={focusId.current === r.id} required onSave={(v) => save(r.id, { title: v })} onPasteMany={onPaste(i, "title")} />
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
                    <Cell value={r.notes ?? ""} edit={canEdit} multiline label={`Shot ${i + 1} voiceover`} placeholder="Voiceover line" onSave={(v) => save(r.id, { notes: v })} onPasteMany={onPaste(i, "notes")} />
                  </td>
                  <td className="c-ref">
                    <div className="shots-ref">
                      {canEdit && <Cell value={r.refUrl ?? ""} edit label={`Shot ${i + 1} reference link`} placeholder="Paste a link" onSave={(v) => save(r.id, { refUrl: v })} onPasteMany={onPaste(i, "refUrl")} />}
                      {r.refUrl && (
                        <a href={r.refUrl} target="_blank" rel="noreferrer" className="shots-open" title={r.refUrl}>
                          {canEdit ? <Icon name="external" size={14} /> : <>Open <Icon name="external" size={12} /></>}
                          {canEdit && <span className="sr-only">Open link</span>}
                        </a>
                      )}
                    </div>
                  </td>
                  <td className="c-com">
                    <Cell value={r.comments ?? ""} edit={canEdit} multiline label={`Shot ${i + 1} comments`} placeholder="Notes for the crew" onSave={(v) => save(r.id, { comments: v })} onPasteMany={onPaste(i, "comments")} />
                  </td>
                  {canEdit && (
                    <td className="c-act">
                      <div className="shots-actions">
                        <button type="button" className="icon-btn" title="Add a shot below" aria-label={`Add a shot below shot ${i + 1}`} disabled={adding} onClick={() => add(r.id)}>
                          <Icon name="plus" size={14} />
                        </button>
                        <button type="button" className="icon-btn" title="Delete shot" aria-label={`Delete shot ${i + 1}`} onClick={() => remove(r)}>
                          <Icon name="trash" size={14} />
                        </button>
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
